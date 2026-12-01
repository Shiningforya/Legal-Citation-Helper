//! 扫描版 PDF 的文字识别（OCR）：使用操作系统自带的识别引擎，不需要另外下载
//! macOS：Vision 框架（支持简体中文）；Windows：Windows.Media.Ocr（使用系统已安装的中文识别数据）
//! 输入为页面渲染出的 PNG，输出每一行的文字与位置（相对于图片的 0–1 坐标，原点在左上角）

#[derive(serde::Serialize)]
pub struct OcrLine {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub conf: f32,
}

#[cfg(target_os = "macos")]
pub fn recognize(png: &[u8]) -> Result<Vec<OcrLine>, String> {
    use objc2::rc::Retained;
    use objc2::AnyThread;
    use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest};

    // Vision 需要图片文件或 CGImage；写入临时文件，识别后立即删除
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let path = std::env::temp_dir().join(format!("lci-ocr-{}-{stamp}.png", std::process::id()));
    std::fs::write(&path, png).map_err(|e| e.to_string())?;
    let run = || -> Result<Vec<OcrLine>, String> {
        let p = path.to_str().ok_or("临时文件路径无效")?;
        let url = NSURL::fileURLWithPath(&NSString::from_str(p));
        let handler = unsafe { VNImageRequestHandler::initWithURL_options(VNImageRequestHandler::alloc(), &url, &NSDictionary::new()) };
        let req = VNRecognizeTextRequest::new();
        req.setRecognitionLanguages(&NSArray::from_retained_slice(&[NSString::from_str("zh-Hans"), NSString::from_str("en-US")]));
        req.setUsesLanguageCorrection(true);
        let as_req: Retained<VNRequest> = Retained::into_super(Retained::into_super(req.clone()));
        handler.performRequests_error(&NSArray::from_retained_slice(&[as_req])).map_err(|e| e.localizedDescription().to_string())?;
        let mut out = Vec::new();
        if let Some(results) = req.results() {
            for obs in results.iter() {
                let cands = obs.topCandidates(1);
                if let Some(c) = cands.firstObject() {
                    let bb = unsafe { obs.boundingBox() };   // Vision 的坐标原点在左下角
                    out.push(OcrLine {
                        text: c.string().to_string(),
                        x: bb.origin.x,
                        y: 1.0 - bb.origin.y - bb.size.height,
                        w: bb.size.width,
                        h: bb.size.height,
                        conf: c.confidence(),
                    });
                }
            }
        }
        Ok(out)
    };
    let res = run();
    let _ = std::fs::remove_file(&path);
    res
}

#[cfg(windows)]
pub fn recognize(png: &[u8]) -> Result<Vec<OcrLine>, String> {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

    let run = || -> windows::core::Result<Vec<OcrLine>> {
        unsafe {
            let _ = windows::Win32::System::WinRT::RoInitialize(windows::Win32::System::WinRT::RO_INIT_MULTITHREADED);
        }
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(png)?;
        writer.StoreAsync()?.join()?;
        writer.FlushAsync()?.join()?;
        writer.DetachStream()?;
        stream.Seek(0)?;
        let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
        let bmp = decoder.GetSoftwareBitmapAsync()?.join()?;
        let (pw, ph) = (bmp.PixelWidth()? as f64, bmp.PixelHeight()? as f64);
        // 优先简体中文；系统没有中文识别数据时退回用户语言
        let engine = match Language::CreateLanguage(&HSTRING::from("zh-Hans-CN")).and_then(|l| OcrEngine::TryCreateFromLanguage(&l)) {
            Ok(e) => e,
            Err(_) => OcrEngine::TryCreateFromUserProfileLanguages()?,
        };
        let result = engine.RecognizeAsync(&bmp)?.join()?;
        let mut out = Vec::new();
        for line in result.Lines()? {
            let text = line.Text()?.to_string();
            let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, 0f64, 0f64);
            for word in line.Words()? {
                let r = word.BoundingRect()?;
                x0 = x0.min(r.X as f64);
                y0 = y0.min(r.Y as f64);
                x1 = x1.max((r.X + r.Width) as f64);
                y1 = y1.max((r.Y + r.Height) as f64);
            }
            if x1 > x0 && pw > 0.0 && ph > 0.0 {
                out.push(OcrLine { text, x: x0 / pw, y: y0 / ph, w: (x1 - x0) / pw, h: (y1 - y0) / ph, conf: 1.0 });
            }
        }
        Ok(out)
    };
    run().map_err(|e| format!("Windows 文字识别失败：{}（请确认系统已安装中文语言包）", e.message()))
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn recognize(_png: &[u8]) -> Result<Vec<OcrLine>, String> {
    Err("此系统不支持文字识别".into())
}
