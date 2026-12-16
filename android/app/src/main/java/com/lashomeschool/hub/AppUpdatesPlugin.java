package com.lashomeschool.hub;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

@CapacitorPlugin(name = "AppUpdates")
public class AppUpdatesPlugin extends Plugin {
    private static final String REQUIRED_VERSION = "requiredVersion";
    @androidx.annotation.VisibleForTesting
    AppUpdateManager manager;
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private SharedPreferences preferences;
    private AppUpdateInfo offer;
    private long installedVersion;

    @Override
    public void load() {
        Context context = getContext();
        manager = AppUpdateManagerFactory.create(context);
        preferences = context.getSharedPreferences("playUpdates", Context.MODE_PRIVATE);
        try {
            installedVersion = PackageInfoCompat.getLongVersionCode(
                context.getPackageManager().getPackageInfo(context.getPackageName(), 0)
            );
        } catch (PackageManager.NameNotFoundException error) {
            throw new IllegalStateException(error);
        }
        if (preferences.getInt(REQUIRED_VERSION, 0) <= installedVersion) {
            preferences.edit().remove(REQUIRED_VERSION).apply();
        }
        launcher = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            // Neither cancellation nor RESULT_OK proves that the app was replaced.
            // The foreground check always decides whether to unlock.
            result -> offer = null
        );
    }

    @PluginMethod
    public void check(PluginCall call) {
        manager.getAppUpdateInfo()
            .addOnSuccessListener(info -> {
                int availability = info.updateAvailability();
                boolean resuming = availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
                if (resuming || availability == UpdateAvailability.UPDATE_AVAILABLE) {
                    int version = info.availableVersionCode();
                    if (version > installedVersion) {
                        preferences.edit().putInt(REQUIRED_VERSION, version).apply();
                    }
                    boolean immediate = resuming || info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE);
                    offer = immediate ? info : null;
                    String status = resuming ? "inProgress" : (immediate ? "immediate" : "store");
                    call.resolve(new JSObject().put("status", status));
                    return;
                }
                offer = null;
                if (preferences.getInt(REQUIRED_VERSION, 0) > installedVersion) {
                    call.resolve(new JSObject().put("status", "store"));
                } else if (availability == UpdateAvailability.UPDATE_NOT_AVAILABLE) {
                    call.resolve(new JSObject().put("status", "current"));
                } else {
                    call.reject("Google Play could not confirm the installed version.");
                }
            })
            .addOnFailureListener(error -> {
                if (preferences.getInt(REQUIRED_VERSION, 0) > installedVersion) {
                    call.resolve(new JSObject().put("status", "store"));
                } else {
                    call.reject("Google Play is unavailable.");
                }
            });
    }

    @PluginMethod
    public void startImmediate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            AppUpdateInfo info = offer;
            offer = null; // Play allows a single launch per AppUpdateInfo.
            try {
                if (info != null && manager.startUpdateFlowForResult(
                    info, launcher, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build()
                )) {
                    call.resolve();
                } else {
                    call.reject("Open Google Play to update.");
                }
            } catch (RuntimeException error) {
                call.reject("Open Google Play to update.", error);
            }
        });
    }

    @PluginMethod
    public void openStore(PluginCall call) {
        String id = getContext().getPackageName();
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id))
                .setPackage("com.android.vending"));
            call.resolve();
        } catch (ActivityNotFoundException error) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=" + id)));
                call.resolve();
            } catch (ActivityNotFoundException unavailable) {
                call.reject("Could not open Google Play.");
            }
        }
    }
}
