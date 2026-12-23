import { Component, type ReactNode } from "react";
import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { reportCaughtError } from "@/lib/errorReporting";
import { isReloadingForNewRelease } from "@/lib/staleChunk";

function CrashScreen() {
  const { t } = useTranslation();
  return (
    <ErrorScreen title={t("errors.crashTitle")} message={t("errors.crashMessage")}>
      {/* A plain link and a real reload: the tree that crashed is gone, so both load the document again. */}
      <Button component="a" href="/" variant="default" size="md">
        {t("notFound.backToHome")}
      </Button>
      <Button size="md" onClick={() => window.location.reload()}>
        {t("errors.reload")}
      </Button>
    </ErrorScreen>
  );
}

/** Catches a render error anywhere below it, so a crash shows a way out instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // A stale tab reloading for a new release is expected, not a defect to report.
    if (!isReloadingForNewRelease()) reportCaughtError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return isReloadingForNewRelease() ? <LoadingScreen /> : <CrashScreen />;
  }
}
