#include <windows.h>
#include <UIAutomation.h>
#include <wrl/client.h>
#include <cstdio>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <string>
#include <thread>
#include <atomic>
#include <unordered_map>
#include <optional>
#include <mutex>

static std::atomic<bool> g_running{true};
static std::mutex g_output;
using Microsoft::WRL::ComPtr;

static void writeLine(const std::string& line) {
    const std::lock_guard<std::mutex> lock(g_output);
    std::cout << line << std::endl;
}

static std::optional<POINT> getForegroundCaret(HWND foreground) {
    if (!foreground) return std::nullopt;
    const DWORD thread = GetWindowThreadProcessId(foreground, nullptr);
    GUITHREADINFO info = {};
    info.cbSize = sizeof(info);
    if (!thread || !GetGUIThreadInfo(thread, &info) || !info.hwndCaret ||
        !info.hwndFocus || !IsWindowVisible(info.hwndCaret)) return std::nullopt;

    POINT point = {
        info.rcCaret.left + (info.rcCaret.right - info.rcCaret.left) / 2,
        info.rcCaret.top + (info.rcCaret.bottom - info.rcCaret.top) / 2,
    };
    if (!ClientToScreen(info.hwndCaret, &point)) return std::nullopt;
    return point;
}

static std::optional<POINT> rangeEdge(IUIAutomationTextRange* range, bool trailing) {
    SAFEARRAY* rectangles = nullptr;
    if (FAILED(range->GetBoundingRectangles(&rectangles)) || !rectangles) return std::nullopt;
    LONG lower = 0;
    LONG upper = -1;
    double* coordinates = nullptr;
    std::optional<POINT> result;
    if (SUCCEEDED(SafeArrayGetLBound(rectangles, 1, &lower)) &&
        SUCCEEDED(SafeArrayGetUBound(rectangles, 1, &upper)) && upper - lower >= 3 &&
        SUCCEEDED(SafeArrayAccessData(rectangles, reinterpret_cast<void**>(&coordinates)))) {
        const double x = coordinates[0] + (trailing ? coordinates[2] : 0);
        const double y = coordinates[1] + coordinates[3] / 2;
        if (coordinates[3] > 0 && std::isfinite(x) && std::isfinite(y)) {
            result = POINT{static_cast<LONG>(std::lround(x)), static_cast<LONG>(std::lround(y))};
        }
        SafeArrayUnaccessData(rectangles);
    }
    SafeArrayDestroy(rectangles);
    return result;
}

static std::optional<POINT> getAccessibleCaret(IUIAutomation* automation) {
    if (!automation) return std::nullopt;
    ComPtr<IUIAutomationElement> focused;
    if (FAILED(automation->GetFocusedElement(&focused)) || !focused) return std::nullopt;
    BOOL password = FALSE;
    if (SUCCEEDED(focused->get_CurrentIsPassword(&password)) && password) return std::nullopt;

    ComPtr<IUIAutomationTextPattern2> textPattern;
    if (FAILED(focused->GetCurrentPatternAs(UIA_TextPattern2Id, IID_PPV_ARGS(&textPattern))) ||
        !textPattern) return std::nullopt;
    ComPtr<IUIAutomationTextRange> range;
    BOOL active = FALSE;
    if (FAILED(textPattern->GetCaretRange(&active, &range)) || !active || !range) return std::nullopt;

    if (auto point = rangeEdge(range.Get(), false)) return point;
    // Some providers omit a rectangle for the empty caret range. Use the edge of
    // an adjacent character's rectangle without retrieving the character itself.
    ComPtr<IUIAutomationTextRange> next;
    int moved = 0;
    if (SUCCEEDED(range->Clone(&next)) && next &&
        SUCCEEDED(next->MoveEndpointByUnit(TextPatternRangeEndpoint_End, TextUnit_Character, 1, &moved)) &&
        moved != 0) {
        if (auto point = rangeEdge(next.Get(), false)) return point;
    }
    if (SUCCEEDED(range->MoveEndpointByUnit(TextPatternRangeEndpoint_Start, TextUnit_Character, -1, &moved)) &&
        moved != 0) return rangeEdge(range.Get(), true);
    return std::nullopt;
}

static void monitorCaret() {
    const bool initialized = SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
    ComPtr<IUIAutomation> automation;
    if (initialized) {
        CoCreateInstance(__uuidof(CUIAutomation8), nullptr, CLSCTX_INPROC_SERVER,
            IID_PPV_ARGS(&automation));
        ComPtr<IUIAutomation2> settings;
        if (automation && SUCCEEDED(automation.As(&settings))) {
            settings->put_ConnectionTimeout(250);
            settings->put_TransactionTimeout(250);
        }
    }
    std::optional<POINT> lastCaret;
    HWND lastForeground = nullptr;
    while (g_running.load()) {
        const HWND foreground = GetForegroundWindow();
        auto caret = getForegroundCaret(foreground);
        const bool native = caret.has_value();
        if (!native && foreground) caret = getAccessibleCaret(automation.Get());
        if (foreground != GetForegroundWindow()) caret.reset();
        if (caret && (!lastCaret || caret->x != lastCaret->x || caret->y != lastCaret->y ||
            foreground != lastForeground)) {
            writeLine("CARET:" + std::to_string(caret->x) + ":" + std::to_string(caret->y) +
                ":" + std::to_string(reinterpret_cast<std::uintptr_t>(foreground)));
        } else if (!caret && lastCaret) {
            writeLine("CARET:none");
        }
        lastCaret = caret;
        lastForeground = foreground;
        Sleep(native ? 50 : 125);
    }
    automation.Reset();
    if (initialized) CoUninitialize();
}

static void stdinListener() {
    std::string line;
    while (std::getline(std::cin, line)) {
        if (line == "stop") {
            g_running.store(false);
            return;
        }
    }
    g_running.store(false);
}

int main() {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    std::setvbuf(stdout, nullptr, _IONBF, 0);

    std::unordered_map<HCURSOR, std::string> cursorMap;
    cursorMap[LoadCursor(NULL, IDC_ARROW)]    = "arrow";
    cursorMap[LoadCursor(NULL, IDC_IBEAM)]    = "text";
    cursorMap[LoadCursor(NULL, IDC_HAND)]     = "pointer";
    cursorMap[LoadCursor(NULL, IDC_CROSS)]    = "crosshair";
    cursorMap[LoadCursor(NULL, IDC_NO)]       = "not-allowed";
    cursorMap[LoadCursor(NULL, IDC_SIZEWE)]   = "resize-ew";
    cursorMap[LoadCursor(NULL, IDC_SIZENS)]   = "resize-ns";
    cursorMap[LoadCursor(NULL, IDC_SIZEALL)]  = "open-hand";
    cursorMap[LoadCursor(NULL, IDC_WAIT)]     = "arrow";
    cursorMap[LoadCursor(NULL, IDC_APPSTARTING)] = "arrow";

    std::thread listener(stdinListener);
    listener.detach();
    std::thread caretMonitor(monitorCaret);

    std::string lastType;

    while (g_running.load()) {
        CURSORINFO ci = {};
        ci.cbSize = sizeof(ci);

        if (GetCursorInfo(&ci) && (ci.flags & CURSOR_SHOWING)) {
            auto it = cursorMap.find(ci.hCursor);
            std::string type = (it != cursorMap.end()) ? it->second : "arrow";

            if (type != lastType) {
                lastType = type;
                writeLine("STATE:" + type);
            }
        }

        Sleep(50);
    }

    caretMonitor.join();
    return 0;
}
