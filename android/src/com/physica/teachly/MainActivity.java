package com.physica.teachly;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentUris;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Physica Notes for Android boards: the whole app runs offline from the files
 * inside the APK, full screen, with file picking (PDF, PowerPoint, pictures),
 * saving into Downloads/Physica Notes and the microphone for lesson recording.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int REQ_FILE = 1;
    private static final int REQ_MEDIA = 2;
    private static final int REQ_SAVE = 3;

    private static final Map<String, String> MIME = new HashMap<String, String>();
    static {
        MIME.put("html", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("woff2", "font/woff2");
        MIME.put("wasm", "application/wasm");
    }

    private WebView web;
    /** The line being written, drawn by Android ahead of the page (see FastInk). */
    private FastInk ink;
    private ValueCallback<Uri[]> fileCallback;
    /** A microphone request from the page, waiting for the user's answer. */
    private PermissionRequest pendingMedia;
    private byte[] pendingData;
    /** A big file written in pieces, waiting for the system "Save to" screen (Android 7–9). */
    private File pendingFile;
    private String pendingId;
    /** Files being received in pieces from the page: id -> [temp file, name, mime]. */
    private final Map<String, Object[]> parts = new HashMap<String, Object[]>();
    private int partSeq = 0;
    /** What became of those files: id -> 0 = still being written, 1 = saved, 2 = not saved. */
    private final Map<String, Integer> fileStates = new HashMap<String, Integer>();
    private String pendingName;
    private String pendingMime;
    private long lastBack;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        hideSystemBars();

        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE); // the opening screen is white: no dark flash at start
        // No extra View layer: the WebView already draws on the GPU; an extra
        // hardware layer copies every frame once more (slower ink on boards).
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(), "TeachlyAndroid");
        new Thread(new Runnable() {
            @Override
            public void run() {
                dropOldParts();
            }
        }, "tidy").start();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                // Physica Notes' own files are served from the app. A request to any other website (a picture, a font, a
                // script) is refused here, so the device's address is never shared with another site.
                if (!HOST.equals(u.getHost())) {
                    return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, new ByteArrayInputStream(new byte[0]));
                }
                return serve(u);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                // Links to websites open in the browser; nothing else (no intent:, file:, tel: … from a page).
                String sc = u.getScheme();
                if (!"https".equalsIgnoreCase(sc) && !"http".equalsIgnoreCase(sc)) return true;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException e) {
                    toast("No browser found to open the link");
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                String[] types = mimeTypes(params.getAcceptTypes());
                if (types.length > 0) pick.putExtra(Intent.EXTRA_MIME_TYPES, types);
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(pick, "Choose a file"), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    toast("No file manager found on this board");
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        // Only Physica Notes' own page, and only the microphone
                        // (Record lesson). The camera is never allowed.
                        Uri o = request.getOrigin();
                        if (o == null || !HOST.equals(o.getHost())) {
                            request.deny();
                            return;
                        }
                        java.util.ArrayList<String> need = new java.util.ArrayList<>();
                        for (String r : request.getResources()) {
                            String p = androidPermission(r);
                            if (p == null) {
                                request.deny();
                                return;
                            }
                            if (!hasPermission(p)) need.add(p);
                        }
                        if (need.isEmpty()) {
                            request.grant(request.getResources());
                            return;
                        }
                        if (pendingMedia != null) pendingMedia.deny();
                        pendingMedia = request;
                        if (Build.VERSION.SDK_INT >= 23) requestPermissions(need.toArray(new String[0]), REQ_MEDIA);
                    }
                });
            }
        });

        // The WebView sits in a plain frame: the frame (not the WebView, which ignores padding) keeps clear of a notch.
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        ink = new FastInk(this);
        root.addView(ink, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        keepOutOfCutout(root);
        registerBack();
        // Fresh start every time: drop the web cache (notebooks live in the
        // app's own storage and are not touched).
        web.clearCache(true);
        // A new version downloaded last time? Switch to it before the page loads.
        if (!Flavor.PLAY && state == null && Updater.applyPending(this)) toast("Physica Notes updated to the newest version");
        if (state != null) web.restoreState(state);
        else web.loadUrl(START);
        // Quietly look for a newer version (used from the next start).
        if (!Flavor.PLAY) Updater.checkInBackground(getApplicationContext());
    }

    /** Serve the app's own files (packed in assets/www) on a secure address. */
    private WebResourceResponse serve(Uri u) {
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        try {
            // Newest downloaded version first, else the one inside the APK.
            File updated = new File(Updater.current(this), path.substring(1));
            InputStream in = updated.isFile() ? new FileInputStream(updated) : getAssets().open("www" + path);
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
            String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
            WebResourceResponse res = new WebResourceResponse(mime, "utf-8", in);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-cache");
            headers.put("Access-Control-Allow-Origin", "*");
            res.setResponseHeaders(headers);
            return res;
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String[] mimeTypes(String[] accept) {
        java.util.ArrayList<String> out = new java.util.ArrayList<String>();
        if (accept != null) {
            for (String a : accept) {
                if (a == null) continue;
                for (String part : a.split(",")) {
                    String t = part.trim().toLowerCase();
                    if (t.isEmpty()) continue;
                    if (t.equals(".pdf")) t = "application/pdf";
                    else if (t.equals(".pptx")) t = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
                    else if (t.equals(".ppt")) t = "application/vnd.ms-powerpoint";
                    else if (t.equals(".teachly") || t.equals(".json")) t = "*/*";
                    else if (t.startsWith(".")) continue;
                    if (t.equals("*/*")) return new String[0];
                    if (!out.contains(t)) out.add(t);
                }
            }
        }
        return out.toArray(new String[0]);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int i = 0; i < n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[] { data.getData() };
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        if (requestCode == REQ_SAVE && pendingFile != null) {
            final File f = pendingFile;
            final String id = pendingId, name = pendingName;
            pendingFile = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                final Uri to = data.getData();
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        writeTo(to, f, id, "Saved: " + name);
                    }
                }, "save").start();
            } else {
                f.delete();
                setState(id, 2);
            }
            return;
        }
        if (requestCode == REQ_SAVE && pendingData != null) {
            byte[] d = pendingData;
            pendingData = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                try {
                    OutputStream os = getContentResolver().openOutputStream(data.getData());
                    if (os == null) throw new IOException("Could not write the file");
                    os.write(d);
                    os.close();
                    toast("Saved: " + pendingName);
                } catch (Exception e) {
                    toast("Could not save: " + e.getMessage());
                }
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ---- saving files ---------------------------------------------------------

    /** Every touch is shown to the fast ink first (it only watches), then goes to the page as always. */
    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (ink != null) ink.feed(e);
        return super.dispatchTouchEvent(e);
    }

    private class Bridge {
        /** Fast ink: the touch that went down at (x, y) (device pixels in the page) writes with this width and colour. */
        @JavascriptInterface
        public void inkStart(final float x, final float y, final float width, final String color) {
            final int c;
            try {
                c = Color.parseColor(color);
            } catch (IllegalArgumentException e) {
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ink.start(x, y, width, c);
                }
            });
        }

        /** Fast ink: the page now shows the line that started at (x, y) (or dropped it). */
        @JavascriptInterface
        public void inkEnd(final float x, final float y) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ink.end(x, y);
                }
            });
        }

        /** Fast ink on or off (Menu ▸ Settings). */
        @JavascriptInterface
        public void inkOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ink.enabled = on;
                    if (!on) ink.clear();
                }
            });
        }

        @JavascriptInterface
        public void saveFile(String base64, String name, String mime) {
            final byte[] data = Base64.decode(base64, Base64.DEFAULT);
            final String fname = name;
            final String fmime = mime;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    save(data, fname, fmime);
                }
            });
        }

        /**
         * A big file (a long lesson video) comes in pieces so it never has to fit in memory at once:
         * saveBegin, then saveChunk for each piece (base64, a few MB), then saveEnd.
         */
        @JavascriptInterface
        public String saveBegin(String name, String mime) {
            try {
                File f = File.createTempFile("save", ".part", getCacheDir());
                String id = "p" + (++partSeq);
                synchronized (parts) {
                    parts.put(id, new Object[] { f, name, mime });
                }
                return id;
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean saveChunk(String id, String base64) {
            Object[] p;
            synchronized (parts) {
                p = parts.get(id);
            }
            if (p == null) return false;
            try {
                FileOutputStream os = new FileOutputStream((File) p[0], true);
                try {
                    os.write(Base64.decode(base64, Base64.DEFAULT));
                } finally {
                    os.close();
                }
                return true;
            } catch (Exception e) {
                // no room: what was written so far must not stay behind and fill the device
                synchronized (parts) {
                    parts.remove(id);
                }
                ((File) p[0]).delete();
                return false;
            }
        }

        @JavascriptInterface
        public void saveEnd(final String id) {
            final Object[] p;
            synchronized (parts) {
                p = parts.remove(id);
            }
            setState(id, p == null ? 2 : 0);
            if (p == null) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    saveFrom((File) p[0], (String) p[1], (String) p[2], id);
                }
            });
        }

        /** The file sent with saveEnd or backupEndLater: 0 = still being written, 1 = saved, 2 = not saved. */
        @JavascriptInterface
        public int fileState(String id) {
            synchronized (fileStates) {
                Integer s = fileStates.get(id);
                if (s == null) return 2;
                if (s != 0) fileStates.remove(id);
                return s;
            }
        }

        /** backupEnd on its own thread: copying a big backup takes seconds, and the page would stand still for them. */
        @JavascriptInterface
        public void backupEndLater(final String id) {
            setState(id, 0);
            new Thread(new Runnable() {
                @Override
                public void run() {
                    android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                    setState(id, backupEnd(id) ? 1 : 2);
                }
            }, "backup").start();
        }

        /**
         * The backup of all notebooks (pieces from saveBegin / saveChunk) goes into ONE file,
         * Downloads/Physica Notes/<name>, rewritten each time, silently. Android keeps that folder when the app is
         * removed, so the teacher can bring everything back after installing again (Open file). No permission is
         * needed (Android 10+); older Android: false (the teacher makes backups from the Menu).
         */
        @JavascriptInterface
        public boolean backupEnd(String id) {
            Object[] p;
            synchronized (parts) {
                p = parts.remove(id);
            }
            if (p == null) return false;
            File f = (File) p[0];
            String name = (String) p[1];
            String mime = (String) p[2];
            try {
                if (Build.VERSION.SDK_INT < 29) return false;
                ContentResolver cr = getContentResolver();
                Uri coll = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                String dir = Environment.DIRECTORY_DOWNLOADS + "/Physica Notes/";
                Uri uri = null;
                Cursor c = cr.query(coll, new String[] { MediaStore.MediaColumns._ID },
                        MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                        new String[] { name, dir }, null);
                if (c != null) {
                    try {
                        if (c.moveToFirst()) uri = ContentUris.withAppendedId(coll, c.getLong(0));
                    } finally {
                        c.close();
                    }
                }
                // A backup much smaller than the one already there (notebooks lost from the device): the old file is
                // kept first under its own dated name, so it can still bring them back.
                long old = 0;
                if (uri != null && f.length() > 0) {
                    Cursor sc = cr.query(uri, new String[] { MediaStore.MediaColumns.SIZE }, null, null, null);
                    if (sc != null) {
                        try {
                            if (sc.moveToFirst()) old = sc.getLong(0);
                        } finally {
                            sc.close();
                        }
                    }
                    if (old > 512 * 1024 && old > f.length() * 3) {
                        String day = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
                        ContentValues kv = new ContentValues();
                        kv.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replace(".pnbackup", " (kept " + day + ").pnbackup"));
                        kv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                        kv.put(MediaStore.MediaColumns.RELATIVE_PATH, dir);
                        Uri kept = cr.insert(coll, kv);
                        if (kept == null) return false;
                        InputStream in = cr.openInputStream(uri);
                        OutputStream ko = cr.openOutputStream(kept, "wt");
                        if (in == null || ko == null) return false;
                        boolean whole = false;
                        try {
                            byte[] buf = new byte[1 << 16];
                            int n;
                            while ((n = in.read(buf)) > 0) ko.write(buf, 0, n);
                            whole = true;
                        } finally {
                            in.close();
                            ko.close();
                            if (!whole) cr.delete(kept, null, null);
                        }
                    }
                }
                // Not enough room for the new one: the old backup must stay whole (writing would first empty it).
                if (getCacheDir().getUsableSpace() + old < f.length() + 8L * 1024 * 1024) return false;
                if (uri == null) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir);
                    uri = cr.insert(coll, v);
                }
                if (uri == null) return false;
                OutputStream os = cr.openOutputStream(uri, "wt");
                if (os == null) return false;
                copy(f, os);
                return true;
            } catch (Exception e) {
                return false;
            } finally {
                f.delete();
            }
        }

        @JavascriptInterface
        public String version() {
            return "4";
        }
    }

    private static void copy(File from, OutputStream os) throws IOException {
        InputStream in = new FileInputStream(from);
        try {
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        } finally {
            in.close();
            os.close();
        }
    }

    private void setState(String id, int state) {
        synchronized (fileStates) {
            fileStates.put(id, state);
        }
    }

    /** Save a file that was received in pieces (see saveBegin) into Downloads/Physica Notes. */
    private void saveFrom(final File f, final String name, final String mime, final String id) {
        if (Build.VERSION.SDK_INT >= 29) {
            // on its own thread: a big file (a backup with its PDFs) takes seconds, and the app would seem to hang
            new Thread(new Runnable() {
                @Override
                public void run() {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Physica Notes");
                    Uri uri = null;
                    try {
                        uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    } catch (Exception e) {
                        // told below
                    }
                    if (!writeTo(uri, f, id, "Saved in Downloads/Physica Notes: " + name) && uri != null) {
                        try {
                            getContentResolver().delete(uri, null, null); // (no half a file is left there)
                        } catch (Exception e) {
                            // it stays, unfinished
                        }
                    }
                }
            }, "save").start();
            return;
        }
        try {
            pendingFile = f;
            pendingId = id;
            pendingName = name;
            pendingMime = mime;
            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            save.addCategory(Intent.CATEGORY_OPENABLE);
            save.setType(mime);
            save.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(save, REQ_SAVE);
        } catch (Exception e) {
            pendingFile = null;
            f.delete();
            setState(id, 2);
            toast("Could not save: " + e.getMessage());
        }
    }

    /** Copy a received file to its place (not on the screen's thread), tell the teacher, remember how it went. */
    private boolean writeTo(Uri to, File f, String id, String done) {
        String msg = done;
        boolean ok = false;
        try {
            OutputStream os = to == null ? null : getContentResolver().openOutputStream(to);
            if (os == null) throw new IOException("the file could not be made");
            copy(f, os);
            ok = true;
        } catch (Exception e) {
            msg = "Could not save: " + e.getMessage();
        } finally {
            f.delete();
        }
        setState(id, ok ? 1 : 2);
        final String say = msg;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                toast(say);
            }
        });
        return ok;
    }

    /** Pieces of files left behind when the app was closed in the middle of saving (older than an hour). */
    private void dropOldParts() {
        File[] all = getCacheDir().listFiles();
        if (all == null) return;
        for (File f : all) {
            String n = f.getName();
            if (n.startsWith("save") && n.endsWith(".part") && f.lastModified() < System.currentTimeMillis() - 3600000L) f.delete();
        }
    }

    private void save(byte[] data, String name, String mime) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Physica Notes");
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new IOException("Could not create the file");
                OutputStream os = cr.openOutputStream(uri);
                if (os == null) throw new IOException("Could not write the file");
                os.write(data);
                os.close();
            } else {
                // Android 7–9: no storage permission; the system "Save to"
                // screen lets the teacher pick where the file goes.
                pendingData = data;
                pendingName = name;
                pendingMime = mime;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                save.addCategory(Intent.CATEGORY_OPENABLE);
                save.setType(mime);
                save.putExtra(Intent.EXTRA_TITLE, name);
                startActivityForResult(save, REQ_SAVE);
                return;
            }
            toast("Saved in Downloads/Physica Notes: " + name);
        } catch (Exception e) {
            toast("Could not save: " + e.getMessage());
        }
    }

    // ---- permissions ----------------------------------------------------------

    private boolean hasPermission(String p) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    /** The Android permission a web request needs; null = never allowed. */
    private static String androidPermission(String resource) {
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        if (requestCode == REQ_MEDIA && pendingMedia != null) {
            boolean ok = results.length > 0;
            for (int r : results) ok &= r == PackageManager.PERMISSION_GRANTED;
            if (ok) pendingMedia.grant(pendingMedia.getResources());
            else pendingMedia.deny();
            pendingMedia = null;
        }
    }

    // ---- full screen, back button, lifecycle ----------------------------------

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    /** Everything is saved automatically; a second back press within 2 s closes, so a stray tap does not end the lesson. */
    private boolean backClosesNow() {
        long now = System.currentTimeMillis();
        if (now - lastBack < 2000) return true;
        lastBack = now;
        toast("Press back again to close Physica Notes");
        return false;
    }

    @Override
    public void onBackPressed() {
        // Android 12 and older (13+ use the callback below; apps for Android 16 no longer get this call).
        if (backClosesNow()) super.onBackPressed();
    }

    /** Android 13+ back handling (needed when the app targets Android 16, where onBackPressed is not called). */
    private void registerBack() {
        if (Build.VERSION.SDK_INT < 33) return;
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new android.window.OnBackInvokedCallback() {
                    @Override
                    public void onBackInvoked() {
                        if (backClosesNow()) finish();
                    }
                });
    }

    /**
     * Phones with a notch or camera hole: apps for Android 15+ draw under it, so the board keeps clear of it (the
     * toolbar and clock stay fully visible). Boards and tablets without a cutout are not changed.
     */
    private void keepOutOfCutout(View root) {
        if (Build.VERSION.SDK_INT < 28) return;
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                DisplayCutout c = insets.getDisplayCutout();
                if (c != null) v.setPadding(c.getSafeInsetLeft(), c.getSafeInsetTop(), c.getSafeInsetRight(), c.getSafeInsetBottom());
                else v.setPadding(0, 0, 0, 0);
                return insets;
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        hideSystemBars();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show();
    }
}
