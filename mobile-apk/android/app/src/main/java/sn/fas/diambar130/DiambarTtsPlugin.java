package sn.fas.diambar130;

import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name = "DiambarTTS")
public class DiambarTtsPlugin extends Plugin {
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;

    @Override
    public void load() {
        super.load();
        initTts();
    }

    private void initTts() {
        if (tts != null) return;
        tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
            if (status != TextToSpeech.SUCCESS || tts == null) {
                ttsReady = false;
                return;
            }
            int res = tts.setLanguage(Locale.FRANCE);
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                res = tts.setLanguage(Locale.FRENCH);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                tts.setAudioAttributes(attrs);
            }
            ttsReady = (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED)
                || tts.getDefaultVoice() != null;
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        final String text = call.getString("text", "");
        final boolean urgent = Boolean.TRUE.equals(call.getBoolean("urgent", false));
        final Float rateObj = call.getFloat("rate", 1.04f);
        final Float pitchObj = call.getFloat("pitch", 0.90f);
        final Float volObj = call.getFloat("volume", 0.95f);
        final float rate = rateObj != null ? rateObj : 1.04f;
        final float pitch = pitchObj != null ? pitchObj : 0.90f;
        final float vol = volObj != null ? volObj : 0.95f;

        if (text == null || text.trim().isEmpty()) {
            call.resolve();
            return;
        }

        if (getActivity() == null) {
            call.resolve();
            return;
        }

        getActivity().runOnUiThread(() -> {
            if (tts == null) initTts();
            if (!ttsReady || tts == null) {
                JSObject ret = new JSObject();
                ret.put("spoken", false);
                call.resolve(ret);
                return;
            }
            if (!urgent && tts.isSpeaking()) {
                JSObject ret = new JSObject();
                ret.put("spoken", false);
                call.resolve(ret);
                return;
            }
            float safeRate = Math.max(0.75f, Math.min(1.35f, rate));
            float safePitch = Math.max(0.70f, Math.min(1.25f, pitch));
            float safeVol = Math.max(0.25f, Math.min(1.0f, vol));
            tts.setSpeechRate(safeRate);
            tts.setPitch(safePitch);

            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, safeVol);
            int queueMode = urgent ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
            tts.speak(text.trim(), queueMode, params, "diambar_fco_" + System.currentTimeMillis());

            JSObject ret = new JSObject();
            ret.put("spoken", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (tts != null) tts.stop();
            });
        }
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (tts != null) {
            tts.stop();
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
            ttsReady = false;
        }
        super.handleOnDestroy();
    }
}
