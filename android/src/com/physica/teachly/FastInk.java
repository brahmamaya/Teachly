package com.physica.teachly;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.SystemClock;
import android.util.SparseArray;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;

/**
 * Fast ink: the line being written, drawn by Android itself on top of the page, so it shows under the pen one or two
 * frames sooner than the page (a WebView) can draw it. Nothing here decides what is writing: every touch is only
 * remembered, and drawn once the page says "this touch writes, in this colour and width" (start). When the page has
 * the finished line on screen it says so (end) and this copy goes away. Touches the page does not take (the toolbar,
 * a palm, a second finger) are never drawn. Touches are watched, never consumed.
 */
final class FastInk extends View {
    private static final class Stroke {
        final float x0, y0;
        final Path path = new Path();
        float lx, ly;
        boolean shown;
        long upAt;
        float width;
        int color;

        Stroke(float x, float y) {
            x0 = x;
            y0 = y;
            lx = x;
            ly = y;
            path.moveTo(x, y);
            path.lineTo(x + 0.01f, y);
        }
    }

    /** Touches on the screen now, by Android pointer id. */
    private final SparseArray<Stroke> down = new SparseArray<Stroke>();
    /** Every touch still remembered (on the screen, or lifted moments ago), newest last. */
    private final ArrayList<Stroke> all = new ArrayList<Stroke>();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int[] loc = new int[2];
    boolean enabled = true;

    FastInk(Context c) {
        super(c);
        setWillNotDraw(false);
        setClickable(false);
        setFocusable(false);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
    }

    /** Every touch on the window passes here first (from the activity); nothing is taken from the page. */
    void feed(MotionEvent e) {
        if (!enabled) return;
        getLocationInWindow(loc);
        // the activity's events are in window coordinates; this view may sit lower (a notch)
        float ox = -loc[0], oy = -loc[1];
        int act = e.getActionMasked();
        boolean dirty = false;
        if (act == MotionEvent.ACTION_DOWN || act == MotionEvent.ACTION_POINTER_DOWN) {
            int i = e.getActionIndex();
            Stroke s = new Stroke(e.getX(i) + ox, e.getY(i) + oy);
            down.put(e.getPointerId(i), s);
            all.add(s);
            if (all.size() > 24) all.remove(0);
        } else if (act == MotionEvent.ACTION_MOVE) {
            int hs = e.getHistorySize();
            for (int i = 0; i < e.getPointerCount(); i++) {
                Stroke s = down.get(e.getPointerId(i));
                if (s == null) continue;
                for (int h = 0; h < hs; h++) dirty |= add(s, e.getHistoricalX(i, h) + ox, e.getHistoricalY(i, h) + oy);
                dirty |= add(s, e.getX(i) + ox, e.getY(i) + oy);
            }
        } else if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_POINTER_UP) {
            int i = e.getActionIndex();
            Stroke s = down.get(e.getPointerId(i));
            if (s != null) {
                dirty |= add(s, e.getX(i) + ox, e.getY(i) + oy);
                s.upAt = SystemClock.uptimeMillis();
            }
            down.remove(e.getPointerId(i));
            later();
        } else if (act == MotionEvent.ACTION_CANCEL) {
            long now = SystemClock.uptimeMillis();
            for (int i = 0; i < down.size(); i++) down.valueAt(i).upAt = now;
            down.clear();
            later();
        }
        if (dirty) invalidate();
    }

    private boolean add(Stroke s, float x, float y) {
        if (Math.abs(x - s.lx) < 0.5f && Math.abs(y - s.ly) < 0.5f) return false;
        s.path.lineTo(x, y);
        s.lx = x;
        s.ly = y;
        return s.shown;
    }

    /** The page takes the touch that went down at (x, y) (pixels in this view) as writing: draw it from now on. */
    void start(float x, float y, float width, int color) {
        if (!enabled) return;
        Stroke best = nearest(x, y, false);
        if (best == null) return;
        best.shown = true;
        best.width = width;
        best.color = color;
        invalidate();
    }

    /** The page shows the finished line (or dropped it): this copy goes. */
    void end(float x, float y) {
        Stroke s = nearest(x, y, true);
        if (s == null) return;
        all.remove(s);
        invalidate();
    }

    /** Clear everything (the page moved, a tool changed). */
    void clear() {
        for (Stroke s : all) s.shown = false;
        invalidate();
    }

    private Stroke nearest(float x, float y, boolean shown) {
        Stroke best = null;
        float bd = 64 * getResources().getDisplayMetrics().density;
        for (int i = all.size() - 1; i >= 0; i--) {
            Stroke s = all.get(i);
            if (s.shown != shown) continue;
            float d = Math.abs(s.x0 - x) + Math.abs(s.y0 - y);
            if (d < bd) {
                bd = d;
                best = s;
            }
        }
        return best;
    }

    /** Safety: a lifted line the page never ended is dropped after a moment (the page draws it by then). */
    private void later() {
        postDelayed(new Runnable() {
            @Override
            public void run() {
                long now = SystemClock.uptimeMillis();
                boolean dirty = false;
                for (int i = all.size() - 1; i >= 0; i--) {
                    Stroke s = all.get(i);
                    if (s.upAt > 0 && now - s.upAt >= 1200) {
                        dirty |= s.shown;
                        all.remove(i);
                    }
                }
                if (dirty) invalidate();
            }
        }, 1300);
    }

    @Override
    protected void onDraw(Canvas c) {
        for (Stroke s : all) {
            if (!s.shown) continue;
            paint.setColor(s.color);
            paint.setStrokeWidth(s.width);
            c.drawPath(s.path, paint);
        }
    }
}
