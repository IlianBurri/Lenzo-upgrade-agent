#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Werkzeug-Modus: Claude Code startet Lenzo als MCP-Server für Google oder Microsoft (kein Fenster)
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--mcp") {
        lenzo_desktop_lib::mcp_stdio(args.get(2).map(String::as_str).unwrap_or(""));
        return;
    }
    lenzo_desktop_lib::run()
}
