//! Host-facing MCP stdio proxy. Reads mcp-gateway.json and forwards to the app gateway.

use std::env;
use std::path::PathBuf;

fn main() {
    let mut discovery: Option<PathBuf> = None;
    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--discovery" | "-d" => {
                discovery = args.next().map(PathBuf::from);
            }
            "--help" | "-h" => {
                eprintln!(
                    "taudesign-mcp-proxy — TauDesign MCP stdio discovery proxy\n\n\
                     Usage:\n  taudesign-mcp-proxy [--discovery <path>]\n\n\
                     Env:\n  TAUDESIGN_APP_DATA       override app data dir\n  TAUDESIGN_MCP_DISCOVERY  override discovery file path\n"
                );
                std::process::exit(0);
            }
            other => {
                eprintln!("unknown argument: {other}");
                std::process::exit(2);
            }
        }
    }
    let code = app_lib::mcp::stdio_proxy::run_blocking(discovery);
    std::process::exit(code);
}
