package com.lashomeschool.hub;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import com.google.android.play.core.appupdate.testing.FakeAppUpdateManager;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class AppUpdatesTest {
    private String evaluate(ActivityScenario<MainActivity> app, String js) throws Exception {
        CompletableFuture<String> result = new CompletableFuture<>();
        app.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, result::complete));
        return result.get(5, TimeUnit.SECONDS);
    }

    private void awaitPage(ActivityScenario<MainActivity> app, String condition) throws Exception {
        long until = SystemClock.elapsedRealtime() + 15000;
        while (SystemClock.elapsedRealtime() < until) {
            if ("true".equals(evaluate(app, condition))) return;
            SystemClock.sleep(100);
        }
        assertEquals(condition, "true", evaluate(app, condition));
    }

    private void resume(ActivityScenario<MainActivity> app) {
        app.moveToState(Lifecycle.State.CREATED);
        app.moveToState(Lifecycle.State.RESUMED);
    }

    // The WebView paints the locked screen before its native bridge call runs.
    private void awaitPlayPrompt(ActivityScenario<MainActivity> app, FakeAppUpdateManager play) throws Exception {
        CompletableFuture<Boolean> shown = new CompletableFuture<>();
        long until = SystemClock.elapsedRealtime() + 5000;
        while (!shown.isDone() && SystemClock.elapsedRealtime() < until) {
            app.onActivity(activity -> {
                if (play.isImmediateFlowVisible()) shown.complete(true);
            });
            SystemClock.sleep(50);
        }
        assertTrue(evaluate(app, "document.querySelector('#update-message').textContent"), shown.isDone());
    }

    @Test
    public void requiredUpdateSurvivesCancellationAndRestart() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences("playUpdates", Context.MODE_PRIVATE);
        int original = prefs.getInt("requiredVersion", 0);
        int next = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionCode + 1;
        FakeAppUpdateManager play = new FakeAppUpdateManager(context);
        String required = "document.querySelector('#app-update-gate[open] #update-action')?.innerText";
        try {
            prefs.edit().remove("requiredVersion").commit();
            try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
                play.setUpdateNotAvailable();
                app.onActivity(activity -> {
                    AppUpdatesPlugin plugin = (AppUpdatesPlugin) activity.getBridge().getPlugin("AppUpdates").getInstance();
                    plugin.manager = play;
                });
                awaitPage(app, "document.querySelector('#update-message')?.textContent.length > 0");
                resume(app);
                awaitPage(app, "!document.querySelector('#app-update-gate').open && " +
                    "(!document.querySelector('#game-asset-gate').hidden || !!document.querySelector('#root > *'))");

                play.setUpdateAvailable(next);
                resume(app);
                awaitPage(app, required + " === 'Update now'");
                awaitPlayPrompt(app, play);
                app.onActivity(activity -> play.userRejectsUpdate());
                resume(app);
                awaitPage(app, required + " === 'Update now'");
                app.onActivity(activity -> assertFalse(play.isImmediateFlowVisible()));
                evaluate(app, "document.querySelector('#update-action').click()");
                awaitPage(app, required + " === 'Update now'");
                awaitPlayPrompt(app, play);
                assertEquals(next, prefs.getInt("requiredVersion", 0));
            }
            try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
                awaitPage(app, required + " === 'Check again'");
                assertEquals("true", evaluate(app, "document.querySelector('#game-asset-gate').hidden && " +
                    "!document.querySelector('#root > *')"));
            }
        } finally {
            if (original == 0) prefs.edit().remove("requiredVersion").commit();
            else prefs.edit().putInt("requiredVersion", original).commit();
        }
    }
}
