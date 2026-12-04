package com.lashomeschool.hub;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "WorksheetDocuments")
public class WorksheetDocumentsPlugin extends Plugin {
    private final Handler mainThread = new Handler(Looper.getMainLooper());
    private WebView printView;
    private boolean saving;

    @PluginMethod
    public void saveHtml(PluginCall call) {
        String html = call.getString("html");
        if (html == null || html.trim().isEmpty()) {
            call.reject("The worksheet is empty.");
            return;
        }
        String filename = call.getString("filename", "worksheet.html").replaceAll("[/\\\\]", "-");
        mainThread.post(() -> {
            if (saving) {
                call.reject("Close the current save dialog before exporting another worksheet.");
                return;
            }
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("text/html");
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            try {
                saving = true;
                startActivityForResult(call, intent, "onSaveDestination");
            } catch (RuntimeException error) {
                saving = false;
                call.reject("Android could not open the worksheet save dialog.", error);
            }
        });
    }

    @ActivityCallback
    private void onSaveDestination(PluginCall call, ActivityResult result) {
        saving = false;
        if (call == null) return;
        Intent data = result.getData();
        Uri destination = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            call.resolve();
            return;
        }
        getBridge().execute(() -> {
            try (OutputStream output = getContext().getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException("Could not open the selected document");
                output.write(call.getString("html", "").getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException error) {
                call.reject("Android could not save the worksheet to that location.", error);
                return;
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void print(PluginCall call) {
        String html = call.getString("html");
        String title = call.getString("title", "Worksheet");
        if (html == null || html.trim().isEmpty()) {
            call.reject("The worksheet is empty.");
            return;
        }
        mainThread.post(() -> preparePrint(call, html, title));
    }

    private void preparePrint(PluginCall call, String html, String title) {
        if (printView != null) {
            call.reject("Close the current print preview before printing another worksheet.");
            return;
        }
        if (getActivity().isFinishing() || getActivity().isDestroyed()) {
            call.reject("The print window is unavailable.");
            return;
        }
        PrintManager manager = getActivity().getSystemService(PrintManager.class);
        if (manager == null) {
            call.reject("Printing is unavailable on this device.");
            return;
        }

        WebView view = new WebView(getActivity());
        printView = view;
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        Runnable timeout = () -> {
            release(view);
            call.reject("The worksheet preview took too long to load. Try Print again.");
        };
        view.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView loadedView, String url) {
                if (printView != loadedView) return;
                mainThread.removeCallbacks(timeout);
                loadedView.setWebViewClient(new WebViewClient());
                try {
                    PrintDocumentAdapter adapter = loadedView.createPrintDocumentAdapter(title);
                    manager.print(title, retainingAdapter(adapter, loadedView),
                        new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build());
                    call.resolve();
                } catch (RuntimeException error) {
                    release(loadedView);
                    call.reject("Android could not open the print window.", error);
                }
            }
        });
        mainThread.postDelayed(timeout, 15000);
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
    }

    private PrintDocumentAdapter retainingAdapter(PrintDocumentAdapter adapter, WebView view) {
        return new PrintDocumentAdapter() {
            @Override
            public void onStart() {
                adapter.onStart();
            }

            @Override
            public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                    CancellationSignal signal, LayoutResultCallback callback, Bundle extras) {
                adapter.onLayout(oldAttributes, newAttributes, signal, callback, extras);
            }

            @Override
            public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                    CancellationSignal signal, WriteResultCallback callback) {
                adapter.onWrite(pages, destination, signal, callback);
            }

            @Override
            public void onFinish() {
                try {
                    adapter.onFinish();
                } finally {
                    release(view);
                }
            }
        };
    }

    private void release(WebView view) {
        if (printView == view) {
            printView = null;
            view.destroy();
        }
    }

    @Override
    protected void handleOnDestroy() {
        mainThread.removeCallbacksAndMessages(null);
        if (printView != null) release(printView);
    }
}
