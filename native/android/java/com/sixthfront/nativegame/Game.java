package com.sixthfront.nativegame;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.OpenableColumns;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

import org.libsdl.app.SDLActivity;

/** The C++ game's one screen. SDL runs the program (libmain.so); this adds what SDL has no way to ask Android for. */
public class Game extends SDLActivity {
    private static final int PICK = 7001;
    private static volatile int[] edges = new int[4];
    private View cover;

    /** The network's answers go to the program: kind 1 an answer, 2 a failure, 3 open, 4 text, 5 bytes, 6 closed */
    static native void got(int ep, int id, int kind, int status, String head, byte[] body);

    @Override
    protected String[] getLibraries() {
        return new String[] { "main" };
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (mLayout == null) return;
        // the game's name while the program starts
        android.widget.TextView t = new android.widget.TextView(this);
        t.setText("SIXTH FRONT");
        t.setTextColor(0xffe8ecef);
        t.setTextSize(26);
        t.setLetterSpacing(0.3f);
        t.setGravity(android.view.Gravity.CENTER);
        t.setBackgroundColor(0xff0d1012);
        cover = t;
        mLayout.addView(cover, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /** Called when the program has drawn its first picture */
    static void ready() {
        final Game g = (Game) mSingleton;
        if (g == null) return;
        g.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (g.cover != null) { mLayout.removeView(g.cover); g.cover = null; }
            }
        });
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        // the program starts fresh each time
        System.exit(0);
    }

    /** The camera notch, in pixels: top, right, bottom, left */
    static int[] insets() {
        Activity a = mSingleton;
        if (a != null && Build.VERSION.SDK_INT >= 28) {
            WindowInsets w = a.getWindow().getDecorView().getRootWindowInsets();
            DisplayCutout c = w == null ? null : w.getDisplayCutout();
            edges = c == null ? new int[4] : new int[] { c.getSafeInsetTop(), c.getSafeInsetRight(), c.getSafeInsetBottom(), c.getSafeInsetLeft() };
        }
        return edges;
    }

    /** Off, on, off, on, ... in milliseconds */
    static void vibrate(long[] ms) {
        Vibrator v = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(ms, -1)); else v.vibrate(ms, -1);
    }

    /** Opens the phone's file chooser; the file is copied into the app and its path given to the program */
    static boolean pick() {
        final Activity a = mSingleton;
        if (a == null) return false;
        a.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { a.startActivityForResult(Intent.createChooser(i, "Import Sixth Front mod"), PICK); } catch (ActivityNotFoundException e) { /* no file app */ }
            }
        });
        return true;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK) { super.onActivityResult(request, result, data); return; }
        final Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (u == null) return;
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String name = "mod.json";
                    Cursor c = getContentResolver().query(u, null, null, null, null);
                    if (c != null) {
                        int k = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                        if (k >= 0 && c.moveToFirst() && c.getString(k) != null) name = c.getString(k).replaceAll("[/\\\\]", "_");
                        c.close();
                    }
                    File f = new File(getCacheDir(), name);
                    InputStream in = getContentResolver().openInputStream(u);
                    OutputStream out = new FileOutputStream(f);
                    byte[] b = new byte[65536];
                    int n;
                    long all = 0;
                    while ((n = in.read(b)) > 0 && (all += n) < 200000000L) out.write(b, 0, n);
                    out.close();
                    in.close();
                    onNativeDropFile(f.getPath());
                } catch (Exception e) {
                    android.util.Log.w("SixthFront", "the file could not be read", e);
                }
            }
        }).start();
    }

    // ---- going online (Net)
    static void http(int ep, int id, String method, String url, String head, byte[] body) { Net.http(ep, id, method, url, head, body); }
    static void ws(int ep, int id, String url) { Net.ws(ep, id, url); }
    static void wsSend(int id, byte[] data, boolean text) { Net.send(id, data, text); }
    static void wsClose(int id, int code) { Net.close(id, code); }
    static void netReset() { Net.reset(); }
}
