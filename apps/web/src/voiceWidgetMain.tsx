import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./index.css";
import { I18nProvider } from "./i18n/I18nProvider";
import { startI18n, whenLocaleReady } from "./i18n/runtime";
import { VoiceWidget } from "./voiceWidget/VoiceWidget";

const root = document.getElementById("t3-voice-widget");
if (root) {
  startI18n();
  void whenLocaleReady().then(() =>
    createRoot(root).render(
      <I18nProvider>
        <VoiceWidget />
      </I18nProvider>,
    ),
  );
}
