//! Native clipboard write — WKWebView often denies navigator.clipboard / execCommand.

use tauri::AppHandle;

#[tauri::command]
pub fn clipboard_write_text(app: AppHandle, text: String) -> Result<(), String> {
    if text.is_empty() {
        return Err("clipboard text is empty".into());
    }
    write_text_native(&app, &text)
}

#[cfg(target_os = "macos")]
fn write_text_native(app: &AppHandle, text: &str) -> Result<(), String> {
    use std::sync::mpsc;

    let payload = text.to_string();
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    app.run_on_main_thread(move || {
        let result = (|| {
            use objc2::MainThreadMarker;
            use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
            use objc2_foundation::{NSArray, NSString};

            let _mtm = unsafe { MainThreadMarker::new_unchecked() };
            let pb = NSPasteboard::generalPasteboard();
            unsafe {
                pb.clearContents();
                let ns = NSString::from_str(&payload);
                let types = NSArray::from_slice(&[NSPasteboardTypeString]);
                let _ = pb.declareTypes_owner(&types, None);
                if !pb.setString_forType(&ns, NSPasteboardTypeString) {
                    return Err("NSPasteboard setString failed".into());
                }
            }
            Ok(())
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| format!("main thread dispatch failed: {e}"))?;

    rx.recv()
        .map_err(|_| "clipboard main-thread channel closed".to_string())?
}

#[cfg(not(target_os = "macos"))]
fn write_text_native(_app: &AppHandle, text: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::io::Write;
        use std::process::{Command, Stdio};
        let mut child = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "$input | Set-Clipboard",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() {
            return Ok(());
        }
        return Err("Set-Clipboard failed".into());
    }
    #[cfg(target_os = "linux")]
    {
        use std::io::Write;
        use std::process::{Command, Stdio};
        for (bin, args) in [("wl-copy", &[] as &[&str]), ("xclip", &["-selection", "clipboard"] as &[&str])] {
            if let Ok(mut child) = Command::new(bin)
                .args(args)
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
            {
                if let Some(mut stdin) = child.stdin.take() {
                    let _ = stdin.write_all(text.as_bytes());
                }
                if child.wait().map(|s| s.success()).unwrap_or(false) {
                    return Ok(());
                }
            }
        }
        return Err("no wl-copy/xclip available".into());
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = text;
        Err("clipboard not supported on this platform".into())
    }
}
