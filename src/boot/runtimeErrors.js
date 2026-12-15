import { boot } from "quasar/wrappers";
import { runtimeFailure } from "src/util/runtimeLog";

export default boot(({ app }) => {
  if (!window.__IKUAIZHAO_NATIVE__?.runtimeLog) return;
  window.addEventListener("error", (event) => {
    runtimeFailure("client", "window.error", event.error, { line: event.lineno, column: event.colno });
  });
  window.addEventListener("unhandledrejection", (event) => {
    runtimeFailure("client", "promise.unhandled", event.reason);
  });
  const previous = app.config.errorHandler;
  app.config.errorHandler = (error, instance, info) => {
    runtimeFailure("client", "vue.error", error);
    if (previous) previous(error, instance, info);
    else console.error(error);
  };
});
