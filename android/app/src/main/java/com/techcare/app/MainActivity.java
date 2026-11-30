package com.techcare.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    private static final String CHANNEL_ID = "techcare_alertas_vencimiento";

    // URL de la página cargada en el WebView. El puente nativo solo atiende a la propia app
    // (hallazgo R-17): si el WebView llegara a mostrar un sitio externo, este no podría usarlo.
    private volatile String urlActual = "";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createNotificationChannel();

        Bridge bridge = getBridge();
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.addJavascriptInterface(new TechCareNativeBridge(), "TechCareNative");
            }
            bridge.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageStarted(WebView view) {
                    urlActual = view.getUrl() != null ? view.getUrl() : "";
                }

                @Override
                public void onPageLoaded(WebView view) {
                    urlActual = view.getUrl() != null ? view.getUrl() : "";
                }
            });
        }
    }

    /** true solo si la página actual es la de la propia app (contenido local de Capacitor). */
    private boolean origenPermitido() {
        Bridge bridge = getBridge();
        if (bridge == null) return false;
        String local = bridge.getLocalUrl();
        String app = bridge.getAppUrl();
        String actual = urlActual;
        return (local != null && actual.startsWith(local)) || (app != null && actual.startsWith(app));
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            CharSequence name = "Alertas Críticas de Mantenimiento TechCare";
            String description = "Notificaciones de semáforo en rojo y vencimientos de equipos en pantalla de bloqueo";
            int importance = NotificationManager.IMPORTANCE_HIGH;
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, name, importance);
            channel.setDescription(description);
            channel.enableVibration(true);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager notificationManager = getSystemService(NotificationManager.class);
            if (notificationManager != null) {
                notificationManager.createNotificationChannel(channel);
            }
        }
    }

    public class TechCareNativeBridge {
        @JavascriptInterface
        public boolean saveLabelImage(String base64Data, String fileName) {
            if (!origenPermitido()) return false;
            try {
                if (base64Data == null || base64Data.isEmpty()) return false;
                String cleanBase64 = base64Data;
                int commaIdx = base64Data.indexOf(",");
                if (commaIdx != -1) {
                    cleanBase64 = base64Data.substring(commaIdx + 1);
                }
                byte[] decodedBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
                Bitmap bitmap = BitmapFactory.decodeByteArray(decodedBytes, 0, decodedBytes.length);
                if (bitmap == null) return false;

                String safeName = (fileName == null || fileName.isEmpty())
                        ? "TechCare_Etiqueta_" + System.currentTimeMillis() + ".png"
                        : fileName;
                if (!safeName.toLowerCase().endsWith(".png")) {
                    safeName += ".png";
                }

                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/TechCare");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                }

                Uri imageUri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (imageUri == null) return false;

                try (OutputStream out = resolver.openOutputStream(imageUri)) {
                    if (out == null) return false;
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(imageUri, values, null, null);
                }

                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Etiqueta guardada en Galería (Álbum TechCare)",
                        Toast.LENGTH_SHORT
                ).show());
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (!origenPermitido()) return;
            if (Build.VERSION.SDK_INT >= 33) {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            1001
                    );
                }
            }
        }

        @JavascriptInterface
        public boolean sendMaintenanceNotification(String title, String body, String serial) {
            if (!origenPermitido()) return false;
            try {
                createNotificationChannel();
                requestNotificationPermission();

                Intent intent = new Intent(MainActivity.this, MainActivity.class);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pendingIntent = PendingIntent.getActivity(MainActivity.this, 0, intent, flags);

                NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, CHANNEL_ID)
                        .setSmallIcon(android.R.drawable.ic_dialog_alert)
                        .setContentTitle(title)
                        .setContentText(body)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                        .setPriority(NotificationCompat.PRIORITY_MAX)
                        .setCategory(NotificationCompat.CATEGORY_ALARM)
                        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                        .setDefaults(NotificationCompat.DEFAULT_ALL)
                        .setAutoCancel(true)
                        .setContentIntent(pendingIntent);

                NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) {
                    int notifId = (serial != null ? serial.hashCode() : (int) System.currentTimeMillis());
                    manager.notify(notifId, builder.build());
                    return true;
                }
                return false;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }
    }
}
