// 法学引注助手 · 桌面版（Tauri，使用系统自带浏览器内核）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ocr;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const KEYCHAIN_SERVICE: &str = "法学引注助手";
const SECRET_KEYS: &[&str] = &["aikey", "davpass"];

/* ---------------- 本机数据：设置与文献库 ---------------- */
struct AppData {
    file: PathBuf,
    store: Mutex<Map<String, Value>>,
}

fn read_store(path: &Path) -> Option<Map<String, Value>> {
    let text = fs::read_to_string(path).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    v.get("store").and_then(|s| s.as_object()).cloned()
}

fn write_store(data: &AppData) {
    let store = data.store.lock().unwrap();
    let mut root = Map::new();
    root.insert("store".into(), Value::Object(store.clone()));
    let text = serde_json::to_string(&Value::Object(root)).unwrap_or_default();
    let tmp = data.file.with_extension("json.tmp");
    if fs::write(&tmp, text).is_ok() {
        let _ = fs::rename(&tmp, &data.file);
    }
}

#[tauri::command]
fn store_set(data: State<AppData>, key: String, value: Value) {
    {
        let mut s = data.store.lock().unwrap();
        if value.is_null() {
            s.remove(&key);
        } else {
            s.insert(key, value);
        }
    }
    write_store(&data);
}

/* ---------------- API 密钥 ----------------
 * Windows：凭据管理器。
 * macOS：程序数据目录中的 secrets.json（仅本账户可读写）。桌面版没有正式开发者签名，钥匙串只信任保存密钥时的那个版本，
 * 每次更新后都会反复要求授权；因此改存本机文件。旧版存入钥匙串的密钥在第一次用到时读取一次（按需迁移），之后不再访问钥匙串。 */
const USE_SECRET_FILE: bool = cfg!(target_os = "macos");
static SECRET_LOCK: Mutex<()> = Mutex::new(());

fn read_secret(key: &str) -> String {
    keyring::Entry::new(KEYCHAIN_SERVICE, key).and_then(|e| e.get_password()).unwrap_or_default()
}

/// 钥匙串中是否有旧版保存的密钥：只查条目是否存在，不读取内容，不会弹出授权
#[cfg(target_os = "macos")]
fn keychain_has(key: &str) -> bool {
    use security_framework::item::{ItemClass, ItemSearchOptions, Limit};
    const NOT_FOUND: i32 = -25300;
    match ItemSearchOptions::new().class(ItemClass::generic_password()).service(KEYCHAIN_SERVICE).account(key).load_attributes(true).limit(Limit::Max(1)).search() {
        Ok(r) => !r.is_empty(),
        Err(e) => e.code() != NOT_FOUND,
    }
}
#[cfg(not(target_os = "macos"))]
fn keychain_has(_key: &str) -> bool {
    false
}

fn secrets_path(data: &AppData) -> PathBuf {
    data.file.with_file_name("secrets.json")
}

/// secrets.json：{ "secrets": { 键: 值 }, "migrated": [已不再需要读取钥匙串的键] }
fn read_secret_file(p: &Path) -> (Map<String, Value>, Vec<String>) {
    let v: Value = fs::read_to_string(p).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    let secrets = v.get("secrets").and_then(|s| s.as_object()).cloned().unwrap_or_default();
    let migrated = v.get("migrated").and_then(|m| m.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    (secrets, migrated)
}

fn write_secret_file(p: &Path, secrets: &Map<String, Value>, migrated: &[String]) -> Result<(), String> {
    use std::io::Write;
    let text = serde_json::json!({ "secrets": secrets, "migrated": migrated }).to_string();
    let tmp = p.with_extension("json.tmp");
    let _ = fs::remove_file(&tmp);
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(&tmp).map_err(|e| e.to_string())?;
    f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())?;
    drop(f);
    fs::rename(&tmp, p).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_set(data: State<AppData>, key: String, value: String) -> Result<(), String> {
    if USE_SECRET_FILE {
        let _g = SECRET_LOCK.lock().unwrap();
        let p = secrets_path(&data);
        let (mut secrets, mut migrated) = read_secret_file(&p);
        if value.is_empty() { secrets.remove(&key); } else { secrets.insert(key.clone(), Value::String(value)); }
        if !migrated.contains(&key) { migrated.push(key); }   // 用户已重新设置，不再读取钥匙串中的旧值
        return write_secret_file(&p, &secrets, &migrated);
    }
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key).map_err(|e| e.to_string())?;
    if value.is_empty() {
        match entry.delete_credential() {
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    } else {
        entry.set_password(&value).map_err(|e| e.to_string())
    }
}

/// 第一次用到某个密钥时调用：macOS 上把旧版存入钥匙串的值转存到 secrets.json，并删除钥匙串中的条目
#[tauri::command]
async fn secret_migrate(data: State<'_, AppData>, key: String) -> Result<String, String> {
    if !USE_SECRET_FILE {
        return Ok(read_secret(&key));
    }
    let _g = SECRET_LOCK.lock().unwrap();
    let p = secrets_path(&data);
    let (mut secrets, mut migrated) = read_secret_file(&p);
    if !migrated.contains(&key) {
        // 可能弹出一次钥匙串授权；用户拒绝或读取失败时不记为已迁移，下次启动后还可再读
        let old = match keyring::Entry::new(KEYCHAIN_SERVICE, &key).and_then(|e| e.get_password()) {
            Ok(v) => v,
            Err(keyring::Error::NoEntry) => String::new(),
            Err(e) => return Err(e.to_string()),
        };
        if !old.is_empty() && !secrets.contains_key(&key) { secrets.insert(key.clone(), Value::String(old.clone())); }
        migrated.push(key.clone());
        write_secret_file(&p, &secrets, &migrated)?;
        if !old.is_empty() {
            if let Ok(e) = keyring::Entry::new(KEYCHAIN_SERVICE, &key) { let _ = e.delete_credential(); }
        }
    }
    Ok(secrets.get(&key).and_then(|v| v.as_str()).unwrap_or("").to_string())
}

/* ---------------- AI 请求：由程序本身发出，不受网页跨域限制 ---------------- */
#[derive(Deserialize)]
struct NetReq {
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
}
#[derive(Serialize, Default)]
struct NetRes {
    status: u16,
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
}

#[tauri::command]
async fn net_request(req: NetReq) -> NetRes {
    let fail = |e: String| NetRes { error: Some(e), ..Default::default() };
    if !(req.url.starts_with("https://") || req.url.starts_with("http://")) {
        return fail("仅支持 http/https 地址".into());
    }
    // 只有检查更新跟随系统代理；同步、AI 等请求保持直连（macOS 的系统代理不会应用“忽略的主机”，会影响局域网同步）
    let mut builder = reqwest::Client::builder().timeout(std::time::Duration::from_secs(180));
    if !["https://api.github.com/", "https://raw.githubusercontent.com/"].iter().any(|h| req.url.starts_with(h)) {
        builder = builder.no_proxy();
    }
    let client = match builder.build() {
        Ok(c) => c,
        Err(e) => return fail(e.to_string()),
    };
    let method = reqwest::Method::from_bytes(req.method.unwrap_or_else(|| "POST".into()).as_bytes()).unwrap_or(reqwest::Method::POST);
    let mut rb = client.request(method, &req.url);
    for (k, v) in req.headers.unwrap_or_default() {
        rb = rb.header(k, v);
    }
    if let Some(b) = req.body {
        rb = rb.body(b);
    }
    match rb.send().await {
        Ok(res) => {
            let status = res.status().as_u16();
            let etag = res.headers().get("etag").and_then(|v| v.to_str().ok()).map(String::from);
            match res.text().await {
                Ok(text) => NetRes { status, text, error: None, etag },
                Err(e) => fail(e.to_string()),
            }
        }
        Err(e) => fail(e.to_string()),
    }
}

/* ---------------- WebDAV 同步：在库目录与服务器之间直接传输文件 ---------------- */
#[derive(Deserialize)]
struct DavArgs {
    url: String,
    auth: String,
    dir: Option<String>,
    rel: String,
}
#[derive(Serialize, Default)]
struct DavRes {
    status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}
fn dav_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().no_proxy().timeout(std::time::Duration::from_secs(600)).build().map_err(|e| e.to_string())
}
#[tauri::command]
async fn dav_upload(app: AppHandle, a: DavArgs) -> DavRes {
    let run = async {
        if !(a.url.starts_with("https://") || a.url.starts_with("http://")) { return Err("仅支持 http/https 地址".to_string()); }
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let p = in_lib(&root, &a.rel)?;
        let bytes = fs::read(&p).map_err(|e| e.to_string())?;
        let size = bytes.len() as u64;
        let res = dav_client()?.put(&a.url).header("Authorization", &a.auth).body(bytes).send().await.map_err(|e| e.to_string())?;
        Ok(DavRes { status: res.status().as_u16(), size: Some(size), error: None })
    };
    run.await.unwrap_or_else(|e| DavRes { error: Some(e), ..Default::default() })
}
#[tauri::command]
async fn dav_download(app: AppHandle, a: DavArgs) -> DavRes {
    let run = async {
        if !(a.url.starts_with("https://") || a.url.starts_with("http://")) { return Err("仅支持 http/https 地址".to_string()); }
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let p = in_lib(&root, &a.rel)?;
        let res = dav_client()?.get(&a.url).header("Authorization", &a.auth).send().await.map_err(|e| e.to_string())?;
        let status = res.status().as_u16();
        if status != 200 { return Ok(DavRes { status, ..Default::default() }); }
        let bytes = res.bytes().await.map_err(|e| e.to_string())?;
        if let Some(d) = p.parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        // 先写临时文件再替换，避免中断时留下残缺文件
        let tmp = p.with_file_name(format!(".{}.part", p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
        fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
        if p.exists() { let _ = fs::remove_file(&p); }
        fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
        Ok(DavRes { status, size: Some(bytes.len() as u64), error: None })
    };
    run.await.unwrap_or_else(|e| DavRes { error: Some(e), ..Default::default() })
}
/// 文件大小与修改时间（毫秒），供同步判断本地是否改动
#[tauri::command]
fn file_stat(app: AppHandle, a: FileArgs) -> HashMap<String, (u64, u64)> {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    a.rels.unwrap_or_default().into_iter().filter_map(|r| {
        let m = fs::metadata(in_lib(&root, &r).ok()?).ok()?;
        if !m.is_file() { return None; }
        let t = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64;
        Some((r, (m.len(), t)))
    }).collect()
}

/* ---------------- 文献库数据保存在库目录中（供坚果云、iCloud 等同步盘同步） ---------------- */
const LIBDATA_NAME: &str = "法学引注助手-文献库";
#[derive(Serialize, Default)]
struct LibData {
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    mtime: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}
fn mtime_ms(p: &Path) -> u64 {
    fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}
#[tauri::command]
fn libdata_read(app: AppHandle, a: FileArgs) -> LibData {
    let p = lib_root(&app, a.dir.as_deref().unwrap_or("")).join(format!("{LIBDATA_NAME}.json"));
    match fs::read_to_string(&p) {
        Ok(t) => LibData { text: Some(t), mtime: mtime_ms(&p), error: None },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => LibData::default(),
        Err(e) => LibData { error: Some(e.to_string()), ..Default::default() },
    }
}
#[tauri::command]
fn libdata_write(app: AppHandle, a: FileArgs) -> LibData {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    let p = root.join(format!("{LIBDATA_NAME}.json"));
    let tmp = root.join(format!(".{LIBDATA_NAME}.json.part"));
    let run = || -> Result<LibData, String> {
        fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        fs::write(&tmp, a.content.unwrap_or_default()).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
        Ok(LibData { text: None, mtime: mtime_ms(&p), error: None })
    };
    run().unwrap_or_else(|e| LibData { error: Some(e), ..Default::default() })
}
/// 同步盘产生的冲突副本（文件名以“法学引注助手-文献库”开头的其他 .json）
#[tauri::command]
fn libdata_conflicts(app: AppHandle, a: FileArgs) -> Vec<(String, String)> {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    let main = format!("{LIBDATA_NAME}.json");
    fs::read_dir(&root).map(|rd| rd.filter_map(|e| e.ok()).filter_map(|e| {
        let name = e.file_name().to_string_lossy().into_owned();
        if name == main || !name.starts_with(LIBDATA_NAME) || !name.to_lowercase().ends_with(".json") { return None; }
        fs::read_to_string(e.path()).ok().map(|t| (name, t))
    }).collect()).unwrap_or_default()
}

/* ---------------- 文献管理：本地库目录中的附件 ---------------- */
fn default_lib_dir(app: &AppHandle) -> PathBuf {
    app.path().document_dir().unwrap_or_else(|_| PathBuf::from(".")).join("法学引注助手文献库")
}
fn lib_root(app: &AppHandle, dir: &str) -> PathBuf {
    if dir.trim().is_empty() { default_lib_dir(app) } else { PathBuf::from(dir) }
}
/// 把“a/b/c”形式的名字清洗成安全的路径段
fn safe_segs(name: &str) -> Vec<String> {
    const RESERVED: &[&str] = &["con", "prn", "aux", "nul"];
    let segs: Vec<String> = name
        .split('/')
        .map(|s| {
            let cleaned: String = s.chars().map(|c| if "\\/:*?\"<>|".contains(c) || (c as u32) < 0x20 { '_' } else { c }).collect();
            let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
            let cleaned = cleaned.trim_end_matches(['.', ' ']).chars().take(120).collect::<String>();
            let lower = cleaned.to_lowercase();
            let reserved = RESERVED.contains(&lower.as_str()) || ((lower.starts_with("com") || lower.starts_with("lpt")) && lower.len() == 4 && lower.chars().last().map_or(false, |c| c.is_ascii_digit()));
            if reserved { cleaned + "_" } else { cleaned }
        })
        .filter(|s| !s.is_empty() && s != "." && s != "..")
        .collect();
    if segs.is_empty() { vec!["未命名文献".into()] } else { segs }
}
/// 解析库内相对路径，拒绝越出库目录
fn in_lib(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let mut p = root.to_path_buf();
    for part in rel.split('/') {
        let c = Path::new(part).components().next();
        match c {
            None => continue,
            Some(Component::Normal(_)) if !part.contains('\\') => p.push(part),
            _ => return Err("路径不在本地库目录中".into()),
        }
    }
    Ok(p)
}
fn rel_of(root: &Path, abs: &Path) -> String {
    abs.strip_prefix(root).unwrap_or(abs).components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/")
}
fn unique_path(abs: PathBuf, itself: Option<&Path>) -> PathBuf {
    if !abs.exists() || itself == Some(abs.as_path()) {
        return abs;
    }
    let stem = abs.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = abs.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let parent = abs.parent().map(Path::to_path_buf).unwrap_or_default();
    (2..).map(|i| parent.join(format!("{stem} ({i}){ext}"))).find(|p| !p.exists() || itself == Some(p.as_path())).unwrap()
}
fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    if fs::rename(from, to).is_err() {
        fs::copy(from, to)?;
        fs::remove_file(from)?;
    }
    Ok(())
}
fn ext_of(p: &Path) -> String {
    p.extension().map(|e| format!(".{}", e.to_string_lossy().to_lowercase())).unwrap_or_default()
}

#[derive(Deserialize)]
struct FileArgs {
    dir: Option<String>,
    rel: Option<String>,
    rels: Option<Vec<String>>,
    src: Option<String>,
    name: Option<String>,
    mode: Option<String>,
    from: Option<String>,
    to: Option<String>,
    content: Option<String>,
}
#[derive(Serialize, Default)]
struct FileRes {
    #[serde(skip_serializing_if = "Option::is_none")]
    rel: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}
fn err(e: impl ToString) -> FileRes { FileRes { error: Some(e.to_string()), ..Default::default() } }

#[tauri::command]
fn file_import(app: AppHandle, a: FileArgs) -> FileRes {
    let run = || -> Result<FileRes, String> {
        let src = PathBuf::from(a.src.unwrap_or_default());
        let meta = fs::metadata(&src).map_err(|e| e.to_string())?;
        if !meta.is_file() { return Err("不是文件".into()); }
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let target = in_lib(&root, &(safe_segs(&a.name.unwrap_or_default()).join("/") + &ext_of(&src)))?;
        if target == src { return Ok(FileRes { rel: Some(rel_of(&root, &target)), size: Some(meta.len()), error: None }); }
        if let Some(p) = target.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; }
        let target = unique_path(target, None);
        if a.mode.as_deref() == Some("move") { move_file(&src, &target) } else { fs::copy(&src, &target).map(|_| ()) }.map_err(|e| e.to_string())?;
        Ok(FileRes { rel: Some(rel_of(&root, &target)), size: Some(meta.len()), error: None })
    };
    run().unwrap_or_else(err)
}

#[tauri::command]
fn file_rename(app: AppHandle, a: FileArgs) -> FileRes {
    let run = || -> Result<FileRes, String> {
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let rel = a.rel.unwrap_or_default();
        let from = in_lib(&root, &rel)?;
        if !from.exists() { return Err("文件不存在".into()); }
        let to = in_lib(&root, &(safe_segs(&a.name.unwrap_or_default()).join("/") + &ext_of(&from)))?;
        if to == from { return Ok(FileRes { rel: Some(rel), ..Default::default() }); }
        if let Some(p) = to.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; }
        let to = unique_path(to, Some(&from));
        if to == from { return Ok(FileRes { rel: Some(rel), ..Default::default() }); }
        move_file(&from, &to).map_err(|e| e.to_string())?;
        Ok(FileRes { rel: Some(rel_of(&root, &to)), ..Default::default() })
    };
    run().unwrap_or_else(err)
}

/* ---------------- 笔记（Markdown，保存在本地库目录中） ---------------- */
fn md_path(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let p = in_lib(root, rel)?;
    if ext_of(&p) != ".md" { return Err("只能读写 .md 笔记".into()); }
    Ok(p)
}
#[tauri::command]
fn note_create(app: AppHandle, a: FileArgs) -> FileRes {
    let run = || -> Result<FileRes, String> {
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let segs = safe_segs(&a.name.unwrap_or_default());
        if segs.is_empty() { return Err("笔记名称无效".into()); }
        let to = md_path(&root, &(segs.join("/") + ".md"))?;
        if let Some(p) = to.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; }
        let to = unique_path(to, None);
        fs::write(&to, a.content.unwrap_or_default()).map_err(|e| e.to_string())?;
        Ok(FileRes { rel: Some(rel_of(&root, &to)), ..Default::default() })
    };
    run().unwrap_or_else(err)
}
#[tauri::command]
fn note_write(app: AppHandle, a: FileArgs) -> FileRes {
    let run = || -> Result<FileRes, String> {
        let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
        let rel = a.rel.unwrap_or_default();
        let p = md_path(&root, &rel)?;
        if let Some(d) = p.parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        fs::write(&p, a.content.unwrap_or_default()).map_err(|e| e.to_string())?;
        Ok(FileRes { rel: Some(rel), ..Default::default() })
    };
    run().unwrap_or_else(err)
}
#[tauri::command]
fn note_read(app: AppHandle, a: FileArgs) -> Result<String, String> {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    let p = md_path(&root, &a.rel.unwrap_or_default())?;
    fs::read_to_string(&p).map_err(|e| if e.kind() == std::io::ErrorKind::NotFound { "笔记文件不存在".into() } else { e.to_string() })
}

/// 文字识别：请求体为页面渲染出的 PNG，返回每一行的文字与位置
#[tauri::command]
async fn ocr_image(request: tauri::ipc::Request<'_>) -> Result<Vec<ocr::OcrLine>, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("需要图片数据".into()) };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || ocr::recognize(&bytes)).await.map_err(|e| e.to_string())?
}

/// 在浏览器中打开本项目的发布页（检查更新用；只允许这几个地址）
#[tauri::command]
fn open_release_page(url: String) -> String {
    const OK: &[&str] = &["https://github.com/Shiningforya/Legal-Citation-Helper/", "https://gitee.com/Shiningforya/Legal-Citation-Helper/", "https://shiningforya.github.io/Legal-Citation-Helper/"];
    if !OK.iter().any(|p| url.starts_with(p)) { return "地址不受支持".into(); }
    tauri_plugin_opener::open_url(url, None::<&str>).err().map(|e| e.to_string()).unwrap_or_default()
}

/* ---------------- 应用内更新 ----------------
 * 版本文件 latest.json 与更新包在 Gitee、GitHub Pages、GitHub 发布页各有一份，自动用较快的线路；更新包的签名由 tauri.conf.json 中的公钥校验，不符则拒绝安装。 */
struct PendingUpdate(Mutex<Option<(tauri_plugin_updater::Update, Vec<u8>)>>);

fn update_error(e: tauri_plugin_updater::Error) -> String {
    use tauri_plugin_updater::Error as E;
    match e {
        E::Reqwest(_) | E::Network(_) => "网络连接失败，请检查网络后重试".into(),
        E::ReleaseNotFound | E::TargetNotFound(_) | E::TargetsNotFound(_) => "没有找到适用于这台电脑的更新包".into(),
        E::Minisign(_) | E::Base64(_) | E::SignatureUtf8(_) | E::SignedVersionMismatch { .. } | E::MissingSignedVersion => "更新包校验未通过，已停止更新".into(),
        E::PreviousAppNotRestored(p) => format!("更新失败，原来的程序暂存在 {}，请重新下载安装", p.display()),
        E::Io(e) if e.kind() == std::io::ErrorKind::PermissionDenied => "没有权限替换程序，更新已取消".into(),
        e => format!("更新失败：{e}"),
    }
}

/// 更新线路：(名称, 版本文件, 更新包所在目录, 是否不走代理)。各线路的文件相同，都由内置公钥校验
const UPDATE_LINES: &[(&str, &str, &str, bool)] = &[
    ("gitee", "https://gitee.com/Shiningforya/Legal-Citation-Helper/releases/download/latest/latest.json", "https://gitee.com/Shiningforya/Legal-Citation-Helper/releases/download/v{v}/", true),
    ("pages", "https://shiningforya.github.io/Legal-Citation-Helper/latest.json", "https://shiningforya.github.io/Legal-Citation-Helper/", false),
    ("github", "https://github.com/Shiningforya/Legal-Citation-Helper/releases/latest/download/latest.json", "https://github.com/Shiningforya/Legal-Citation-Helper/releases/download/v{v}/", false),
];
type Update = tauri_plugin_updater::Update;

async fn check_line(app: AppHandle, line: usize) -> Result<Option<Update>, String> {
    use std::time::Duration;
    use tauri_plugin_updater::UpdaterExt;
    let (_, latest, _, direct) = UPDATE_LINES[line];
    let mut b = app
        .updater_builder()
        .timeout(Duration::from_secs(10))
        .configure_client(|c| c.connect_timeout(Duration::from_secs(8)).read_timeout(Duration::from_secs(20)))
        .endpoints(vec![latest.parse().map_err(|_| "地址不正确".to_string())?])
        .map_err(update_error)?;
    if direct {
        b = b.no_proxy();
    }
    let found = b.build().map_err(update_error)?.check().await.map_err(update_error)?;
    Ok(found.map(|mut u| {
        u.timeout = None;   // 10 秒只用于查询，下载另有超时
        u
    }))
}

/// 同时询问各条线路；第一条有回复后再等 1.2 秒，按回复先后返回（None 表示没有新版本）
async fn race_lines(app: &AppHandle) -> Result<Vec<(usize, Option<Update>)>, String> {
    use std::time::Duration;
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    for line in 0..UPDATE_LINES.len() {
        let (tx, app) = (tx.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            let r = check_line(app, line).await;
            let _ = tx.send((line, r));
        });
    }
    drop(tx);
    let (mut got, mut err) = (Vec::new(), String::from("连接超时"));
    let mut deadline = tokio::time::Instant::now() + Duration::from_secs(15);
    while let Ok(Some((line, r))) = tokio::time::timeout_at(deadline, rx.recv()).await {
        match r {
            Ok(u) => {
                if got.is_empty() {
                    deadline = tokio::time::Instant::now() + Duration::from_millis(1200);
                }
                got.push((line, u));
            }
            Err(e) => err = e,
        }
    }
    if got.is_empty() { Err(err) } else { Ok(got) }
}

fn ver_key(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split(['.', '-', '+']).take(3).map(|x| x.parse().unwrap_or(0)).collect()
}
/// 各线路中最新的版本，以及有这个版本的线路（按回复先后）
fn newest(got: &[(usize, Option<Update>)]) -> Option<(&Update, Vec<usize>)> {
    let best = got.iter().filter_map(|(_, u)| u.as_ref()).max_by_key(|u| ver_key(&u.version))?;
    Some((best, got.iter().filter(|(_, u)| u.as_ref().is_some_and(|u| u.version == best.version)).map(|(l, _)| *l).collect()))
}

#[tauri::command]
async fn update_check(app: AppHandle) -> Result<Value, String> {
    let got = race_lines(&app).await?;
    Ok(match newest(&got) {
        Some((u, lines)) => serde_json::json!({ "version": u.version, "notes": u.body, "line": UPDATE_LINES[lines[0]].0 }),
        None => serde_json::json!({ "version": null, "line": UPDATE_LINES[got[0].0].0 }),
    })
}

#[tauri::command]
async fn update_download(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<String, String> {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::time::Duration;
    // 直接从磁盘映像中运行，或被系统放在只读的临时位置运行时，无法替换自身
    #[cfg(target_os = "macos")]
    if let Ok(p) = std::env::current_exe() {
        let p = p.to_string_lossy().to_string();
        if p.contains("/AppTranslocation/") || p.starts_with("/Volumes/") {
            return Err("请先把程序拖到“应用程序”文件夹，重新打开后再更新".into());
        }
    }
    let got = race_lines(&app).await?;
    let Some((best, mut order)) = newest(&got) else { return Err("更新包还没有发布完成，请稍后再试".into()) };
    for l in 0..UPDATE_LINES.len() {
        if !order.contains(&l) {
            order.push(l);   // 没有及时回复的线路放在最后
        }
    }
    let file = best.download_url.path_segments().and_then(|mut s| s.next_back()).unwrap_or_default().to_string();
    let mut err = String::new();
    for (k, &l) in order.iter().enumerate() {
        let (name, _, base, direct) = UPDATE_LINES[l];
        let mut update = got.iter().find(|(x, u)| *x == l && u.is_some()).and_then(|(_, u)| u.clone()).unwrap_or_else(|| best.clone());
        update.version = best.version.clone();
        update.signature = best.signature.clone();
        update.no_proxy = direct;
        let Ok(url) = format!("{}{}", base.replace("{v}", &best.version), file).parse() else { continue };
        update.download_url = url;
        let count = Arc::new(AtomicUsize::new(0));
        let (c, handle) = (count.clone(), app.clone());
        let _ = app.emit("update-progress", serde_json::json!({ "got": 0, "total": 0, "line": name }));
        let task = update.download(
            move |n, total| {
                let g = c.fetch_add(n, Ordering::Relaxed) + n;
                let _ = handle.emit("update-progress", serde_json::json!({ "got": g, "total": total.unwrap_or(0), "line": name }));
            },
            || {},
        );
        // 12 秒内不到 120 KB 就换下一条线路；最后一条只受读取超时限制
        let last = k + 1 == order.len();
        let watch = async {
            let mut before = 0;
            loop {
                tokio::time::sleep(Duration::from_secs(12)).await;
                let now = count.load(Ordering::Relaxed);
                if !last && now - before < 120_000 {
                    return;
                }
                before = now;
            }
        };
        let res = tokio::select! {
            r = task => r.map_err(update_error),
            _ = watch => Err("下载太慢".to_string()),
        };
        match res {
            Ok(bytes) => {
                let version = update.version.clone();
                *pending.0.lock().unwrap() = Some((update, bytes));
                return Ok(version);
            }
            Err(e) => {
                if err.is_empty() || e.contains("校验") {
                    err = e;
                }
            }
        }
    }
    Err(err)
}

#[tauri::command]
async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<(), String> {
    let Some((update, bytes)) = pending.0.lock().unwrap().take() else { return Err("请重新下载更新包".into()) };
    update.install(bytes).map_err(update_error)?;   // Windows：启动安装程序后本程序随即退出，装完自动重新打开
    app.request_restart();
    Ok(())
}

#[tauri::command]
fn file_exists(app: AppHandle, a: FileArgs) -> HashMap<String, bool> {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    a.rels.unwrap_or_default().into_iter().map(|r| { let ok = in_lib(&root, &r).map(|p| p.exists()).unwrap_or(false); (r, ok) }).collect()
}

#[tauri::command]
fn file_open(app: AppHandle, a: FileArgs) -> String {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    match in_lib(&root, &a.rel.unwrap_or_default()) {
        Ok(p) => tauri_plugin_opener::open_path(p, None::<&str>).err().map(|e| e.to_string()).unwrap_or_default(),
        Err(e) => e,
    }
}

#[tauri::command]
fn file_reveal(app: AppHandle, a: FileArgs) -> String {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    match in_lib(&root, &a.rel.unwrap_or_default()) {
        Ok(p) => tauri_plugin_opener::reveal_item_in_dir(p).err().map(|e| e.to_string()).unwrap_or_default(),
        Err(e) => e,
    }
}

#[tauri::command]
fn open_dir(app: AppHandle, dir: String) -> String {
    let root = lib_root(&app, &dir);
    let _ = fs::create_dir_all(&root);
    tauri_plugin_opener::open_path(root, None::<&str>).err().map(|e| e.to_string()).unwrap_or_default()
}

#[tauri::command]
fn file_trash(app: AppHandle, a: FileArgs) -> String {
    let root = lib_root(&app, a.dir.as_deref().unwrap_or(""));
    match in_lib(&root, &a.rel.unwrap_or_default()) {
        Ok(p) if p.exists() => trash::delete(&p).err().map(|e| e.to_string()).unwrap_or_default(),
        Ok(_) => String::new(),
        Err(e) => e,
    }
}

#[tauri::command]
fn file_move(a: FileArgs) -> HashMap<String, FileRes> {
    let from = PathBuf::from(a.from.unwrap_or_default());
    let to = PathBuf::from(a.to.unwrap_or_default());
    let _ = fs::create_dir_all(&to);
    a.rels.unwrap_or_default().into_iter().map(|r| {
        let res = (|| -> Result<FileRes, String> {
            let src = in_lib(&from, &r)?;
            if !src.exists() { return Err("文件不存在".into()); }
            let dst = in_lib(&to, &r)?;
            if let Some(p) = dst.parent() { fs::create_dir_all(p).map_err(|e| e.to_string())?; }
            let dst = unique_path(dst, None);
            move_file(&src, &dst).map_err(|e| e.to_string())?;
            Ok(FileRes { rel: Some(rel_of(&to, &dst)), ..Default::default() })
        })().unwrap_or_else(err);
        (r, res)
    }).collect()
}

/// 读取文件内容（拖入或选择的文献文件），以二进制返回
#[tauri::command]
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 200 * 1024 * 1024 { return Err("文件超过 200 MB".into()); }
    fs::read(&path).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

/* ---------------- 系统对话框 ---------------- */
#[tauri::command]
async fn choose_dir(app: AppHandle, current: String) -> String {
    let mut d = app.dialog().file().set_title("选择本地库目录");
    let start = lib_root(&app, &current);
    if start.exists() { d = d.set_directory(start); }
    d.blocking_pick_folder().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}

#[tauri::command]
async fn pick_files(app: AppHandle) -> Vec<String> {
    app.dialog().file().set_title("选择文件").blocking_pick_files().unwrap_or_default()
        .into_iter().filter_map(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned()).collect()
}

#[tauri::command]
async fn save_file(app: AppHandle, name: String, content: String) -> String {
    let mut d = app.dialog().file().set_title("保存").set_file_name(&name);
    if let Ok(dl) = app.path().download_dir() { d = d.set_directory(dl); }
    match d.blocking_save_file().and_then(|p| p.into_path().ok()) {
        Some(p) => match fs::write(&p, content) { Ok(_) => p.to_string_lossy().into_owned(), Err(e) => format!("ERROR:{e}") },
        None => String::new(),
    }
}

/// 保存二进制文件（如 .docx）：请求体为原始字节，文件名放在 x-name 头（URL 编码）
#[tauri::command]
async fn save_bytes(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("需要二进制数据".into()) };
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).map(pct_decode).unwrap_or_else(|| "导出.docx".into());
    let mut d = app.dialog().file().set_title("保存").set_file_name(&name);
    if let Ok(dl) = app.path().download_dir() { d = d.set_directory(dl); }
    Ok(match d.blocking_save_file().and_then(|p| p.into_path().ok()) {
        Some(p) => match fs::write(&p, bytes) { Ok(_) => p.to_string_lossy().into_owned(), Err(e) => format!("ERROR:{e}") },
        None => String::new(),
    })
}
fn pct_decode(s: &str) -> String {
    let b = s.as_bytes(); let mut out = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
async fn confirm_dialog(app: AppHandle, message: String) -> bool {
    app.dialog().message(message).title("法学引注助手").kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("确定".into(), "取消".into())).blocking_show()
}

/// 开发自检：LCI_SMOKE=<临时目录> 运行时，页面把检查结果交回这里打印后退出
#[tauri::command]
fn smoke_report(app: AppHandle, report: Value) {
    if std::env::var("LCI_SMOKE").is_ok() {
        println!("SMOKE {}", serde_json::to_string_pretty(&report).unwrap_or_default());
        app.exit(0);
    }
}

/// 自检进度（仅在设置了 LCI_SMOKE 时输出到终端）
#[tauri::command]
fn smoke_progress(msg: String) {
    if std::env::var("LCI_SMOKE").is_ok() {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() % 86400).unwrap_or(0);
        println!("PROGRESS {:02}:{:02}:{:02} {msg}", t / 3600, t / 60 % 60, t % 60);
    }
}

/* ---------------- 启动 ---------------- */
fn init_script(app: &AppHandle, data: &AppData) -> String {
    let store = data.store.lock().unwrap().clone();
    // 启动时不访问 macOS 钥匙串（避免授权对话框）：密钥从 secrets.json 读取，旧版钥匙串中的密钥用到时再迁移
    let smoke = std::env::var("LCI_SMOKE").is_ok();
    let (secrets, pending): (Map<String, Value>, Vec<String>) = if smoke {
        (Map::new(), Vec::new())
    } else if USE_SECRET_FILE {
        let (s, migrated) = read_secret_file(&secrets_path(data));
        (s, SECRET_KEYS.iter().map(|k| k.to_string()).filter(|k| !migrated.contains(k) && keychain_has(k)).collect())
    } else {
        (SECRET_KEYS.iter().map(|k| (k.to_string(), Value::String(read_secret(k)))).collect(), Vec::new())
    };
    let platform = if cfg!(target_os = "macos") { "darwin" } else if cfg!(target_os = "windows") { "win32" } else { "linux" };
    let init = serde_json::json!({
        "store": store, "secrets": secrets, "secretPending": pending, "platform": platform,
        "defaultDir": default_lib_dir(app).to_string_lossy(),
        "smoke": std::env::var("LCI_SMOKE").ok(),
    });
    format!("window.__DESKTOP_INIT__ = {};\n{}", init, include_str!("shim.js"))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(PendingUpdate(Mutex::new(None)))
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            let file = dir.join("data.json");
            let mut store = read_store(&file);
            if store.is_none() {
                // 首次运行：迁移旧版（Electron）的设置与文献库
                if let Ok(cfg) = app.path().config_dir() {
                    store = read_store(&cfg.join("法学引注助手").join("data.json"));
                }
            }
            let data = AppData { file, store: Mutex::new(store.unwrap_or_default()) };
            write_store(&data);
            let script = init_script(app.handle(), &data);
            app.manage(data);

            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("法学引注助手")
                .inner_size(1240.0, 860.0)
                .min_inner_size(380.0, 560.0)
                .initialization_script(&script);
            #[cfg(target_os = "macos")]
            let builder = builder
                .accept_first_mouse(true)   // 从其他程序切回来时，第一次点击就生效
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(18.0, 22.0));
            builder.build()?;
            // 中文菜单（保留拷贝、粘贴等快捷键）
            {
                use tauri::menu::{MenuBuilder, PredefinedMenuItem, SubmenuBuilder};
                let h = app.handle();
                let about = PredefinedMenuItem::about(h, Some("关于法学引注助手"), None)?;
                let app_menu = SubmenuBuilder::new(h, "法学引注助手")
                    .item(&about).separator()
                    .item(&PredefinedMenuItem::hide(h, Some("隐藏法学引注助手"))?)
                    .item(&PredefinedMenuItem::hide_others(h, Some("隐藏其他"))?)
                    .separator()
                    .item(&PredefinedMenuItem::quit(h, Some("退出法学引注助手"))?)
                    .build()?;
                let edit = SubmenuBuilder::new(h, "编辑")
                    .item(&PredefinedMenuItem::undo(h, Some("撤销"))?).item(&PredefinedMenuItem::redo(h, Some("重做"))?).separator()
                    .item(&PredefinedMenuItem::cut(h, Some("剪切"))?).item(&PredefinedMenuItem::copy(h, Some("拷贝"))?)
                    .item(&PredefinedMenuItem::paste(h, Some("粘贴"))?).item(&PredefinedMenuItem::select_all(h, Some("全选"))?)
                    .build()?;
                let window = SubmenuBuilder::new(h, "窗口")
                    .item(&PredefinedMenuItem::minimize(h, Some("最小化"))?)
                    .item(&PredefinedMenuItem::fullscreen(h, Some("进入全屏"))?)
                    .item(&PredefinedMenuItem::close_window(h, Some("关闭窗口"))?)
                    .build()?;
                let menu = MenuBuilder::new(h).items(&[&app_menu, &edit, &window]).build()?;
                #[cfg(target_os = "macos")]
                app.set_menu(menu)?;
                #[cfg(not(target_os = "macos"))]
                let _ = menu;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            store_set, secret_set, secret_migrate, net_request, file_import, file_rename, file_exists, file_open, file_reveal,
            open_dir, file_trash, file_move, read_file, choose_dir, pick_files, save_file, save_bytes, confirm_dialog, smoke_report,
            note_create, note_write, note_read, dav_upload, dav_download, file_stat,
            libdata_read, libdata_write, libdata_conflicts, open_release_page, update_check, update_download, update_install, ocr_image, smoke_progress
        ])
        .run(tauri::generate_context!())
        .expect("启动失败");
}
