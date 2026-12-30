import { notifications } from "@mantine/notifications";
import i18n from "@/i18n";

export function notifyError(message: string, title: string = i18n.t("misc.error")): void {
  notifications.show({ title, message, color: "red", autoClose: false });
}

export function notifySuccess(message: string, title: string = i18n.t("misc.success")): void {
  notifications.show({ title, message, color: "green" });
}
