package com.sixthfront.game;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;

/**
 * Hosts the game in a full-screen WebView. The web build ships inside the APK (assets/www)
 * and is served from a virtual https origin, so everything runs offline with the same
 * behaviour as the browser version (ES features, localStorage, WebGL 2, WebAudio).
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final int PICK_MOD_FILE = 7001;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        Window window = getWindow();
        window.setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        useDisplayCutout(window);

        web = new GameView(this);
        web.setBackgroundColor(Color.rgb(13, 16, 18));
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // mod files picked from the phone arrive as content:// URIs
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        web.setWebChromeClient(new WebChromeClient() {
            // "IMPORT MOD FILE" in the game opens the system file picker
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(Intent.createChooser(pick, "Import Sixth Front mod"), PICK_MOD_FILE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serveAsset(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // Stay inside the bundled game; web addresses (signing in with Google, links) open in the browser
                if (url == null || url.startsWith("https://" + HOST + "/")) return url == null;
                if (url.startsWith("https://") || url.startsWith("http://")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { /* no browser */ }
                }
                return true;
            }
        });

        // durable storage for the mod list (window.SixthFrontStore)
        web.addJavascriptInterface(new Store(new File(getFilesDir(), "store")), "SixthFrontStore");

        // a mouse plugged into the phone or tablet (window.SixthFrontMouse)
        web.addJavascriptInterface(new Mouse(), "SixthFrontMouse");

        setContentView(web);
        web.requestFocus(); // a keyboard's keys go to the page
        hideSystemUi();
        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(START_URL);
        }
    }

    /**
     * The page, and the mouse while the game holds it (Android 8 and later). The game then hears how far the mouse
     * moved, its buttons and its wheel (js/input.js, _bindApp). The SDK this is built with is older than those calls:
     * the two methods below take their place by name, and the calls themselves go through reflection.
     */
    private final class GameView extends WebView {
        private static final int SOURCE_MOUSE_RELATIVE = 0x00020004;
        private boolean held, touching;
        private int buttons;
        private float lastX, lastY;

        GameView(Context context) {
            super(context);
        }

        void hold(boolean on) {
            if (Build.VERSION.SDK_INT >= 26) {
                try {
                    if (on) requestFocus();
                    View.class.getMethod(on ? "requestPointerCapture" : "releasePointerCapture").invoke(this);
                } catch (Exception e) {
                    // no such thing on this device
                }
            }
            if (!on || held) {
                if (on) js("window.__sfPointer&&window.__sfPointer(true)");
                return;
            }
            postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (!held) js("window.__sfPointer&&window.__sfPointer(false)");
                }
            }, 400);
        }

        public void onPointerCaptureChange(boolean on) {
            held = on;
            buttons = 0;
            touching = false;
            js("window.__sfPointer&&window.__sfPointer(" + on + ")");
        }

        public boolean onCapturedPointerEvent(MotionEvent e) {
            int action = e.getActionMasked();
            float dx = 0, dy = 0;
            if (action == MotionEvent.ACTION_SCROLL) {
                float v = e.getAxisValue(MotionEvent.AXIS_VSCROLL);
                if (v != 0) js("window.__sfWheel&&window.__sfWheel(" + (-v) + ")");
            } else if ((e.getSource() & SOURCE_MOUSE_RELATIVE) == SOURCE_MOUSE_RELATIVE) {
                for (int i = 0; i < e.getHistorySize(); i++) {
                    dx += e.getHistoricalX(i);
                    dy += e.getHistoricalY(i);
                }
                dx += e.getX();
                dy += e.getY();
            } else {
                // a trackpad says where the finger is
                if (touching && action == MotionEvent.ACTION_MOVE && e.getPointerCount() == 1) {
                    dx = (e.getX() - lastX) * 0.6f;
                    dy = (e.getY() - lastY) * 0.6f;
                }
                touching = action != MotionEvent.ACTION_UP && action != MotionEvent.ACTION_CANCEL
                        && action != MotionEvent.ACTION_POINTER_UP;
                lastX = e.getX();
                lastY = e.getY();
            }
            StringBuilder s = new StringBuilder();
            if (dx != 0 || dy != 0) s.append("window.__sfMouse&&window.__sfMouse(").append(dx).append(',').append(dy).append(");");
            int now = e.getButtonState(), changed = now ^ buttons;
            buttons = now;
            if ((changed & MotionEvent.BUTTON_PRIMARY) != 0) {
                s.append("window.__sfButton&&window.__sfButton(0,").append((now & MotionEvent.BUTTON_PRIMARY) != 0).append(");");
            }
            if ((changed & MotionEvent.BUTTON_SECONDARY) != 0) {
                s.append("window.__sfButton&&window.__sfButton(2,").append((now & MotionEvent.BUTTON_SECONDARY) != 0).append(");");
            }
            if (s.length() > 0) js(s.toString());
            return true;
        }
    }

    /** "Hold the mouse" and "let it go", from the page. */
    private final class Mouse {
        @JavascriptInterface
        public void lock(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (web != null) ((GameView) web).hold(on);
                }
            });
        }
    }

    // Escape on a keyboard is the game's pause key: Android would also turn it into the Back button
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK && (e.getFlags() & KeyEvent.FLAG_FALLBACK) != 0) return true;
        return super.dispatchKeyEvent(e);
    }

    private WebResourceResponse serveAsset(String url) {
        Uri uri = Uri.parse(url);
        if (!HOST.equals(uri.getHost())) return null;
        String path = uri.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
        String mime = mimeType(path);
        try {
            InputStream in = getAssets().open("www" + path);
            HashMap<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-cache");
            headers.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript") ? "UTF-8" : null,
                    200, "OK", headers, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String mimeType(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    // Draw behind camera notches in landscape (API 28+), set reflectively to build against older SDKs
    private static void useDisplayCutout(Window window) {
        if (Build.VERSION.SDK_INT < 28) return;
        try {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.getClass().getField("layoutInDisplayCutoutMode").setInt(lp, 1);
            window.setAttributes(lp);
        } catch (Exception ignored) {
            // older platform without cutout support
        }
    }

    private void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != PICK_MOD_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                int n = data.getClipData().getItemCount();
                result = new Uri[n];
                for (int i = 0; i < n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[] { data.getData() };
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        // Back pauses/resumes the match; from the main menu it leaves the app
        web.evaluateJavascript("(window.__game && window.__game.onBack) ? window.__game.onBack() : 'exit'",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || value.contains("exit")) finish();
                    }
                });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onPause() {
        js("window.__game && window.__game.onAppPause && window.__game.onAppPause()");
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        js("window.__game && window.__game.onAppResume && window.__game.onAppResume()");
        hideSystemUi();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
