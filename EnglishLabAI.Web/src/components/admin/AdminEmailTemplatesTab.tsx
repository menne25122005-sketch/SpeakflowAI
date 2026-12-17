"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminInput,
  useAdminToast,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { emailTemplateService } from "@/services";
import type { EmailTemplateResponse } from "@/types";

type ActiveEmailField = "subject" | "bodyHtml";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderEmailPreview(
  template: string,
  sampleData: Record<string, string>,
  encodeHtml: boolean,
  urlKeySet: Set<string>,
): string {
  if (!template) return "";
  const lowerLookup: Record<string, string> = {};
  for (const [k, v] of Object.entries(sampleData)) {
    lowerLookup[k.toLowerCase()] = v;
  }

  return template.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, rawKey: string) => {
    const lower = rawKey.toLowerCase();
    if (!(lower in lowerLookup)) {
      return match;
    }

    const value = lowerLookup[lower] ?? "";
    if (!encodeHtml) {
      return value.replace(/[\r\n]+/g, " ").trim();
    }

    if (urlKeySet.has(lower)) {
      return isSafeHttpUrl(value) ? escapeHtml(value.trim()) : "#";
    }

    return escapeHtml(value);
  });
}

interface AdminEmailTemplatesTabProps {
  refreshSignal?: number;
}

export function AdminEmailTemplatesTab({ refreshSignal = 0 }: AdminEmailTemplatesTabProps) {
  const toast = useAdminToast();

  const [templates, setTemplates] = useState<EmailTemplateResponse[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>("COURSE_ENROLLED");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Form state cho biểu mẫu đang chọn
  const [isEnabled, setIsEnabled] = useState(true);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [testFeedback, setTestFeedback] = useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  // Theo dõi ô đang focus để chèn {{Key}} đúng vị trí con trỏ
  const [activeField, setActiveField] = useState<ActiveEmailField>("bodyHtml");
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.code === selectedCode) ?? templates[0] ?? null,
    [templates, selectedCode],
  );

  const syncFormFromTemplate = useCallback((tpl: EmailTemplateResponse | null) => {
    if (!tpl) return;
    setIsEnabled(tpl.isEnabled);
    setSubject(tpl.subject);
    setBodyHtml(tpl.bodyHtml);
    setTestFeedback(null);
  }, []);

  const loadTemplates = useCallback(
    async (preserveCode?: string) => {
      setLoading(true);
      setError(null);
      try {
        const list = await emailTemplateService.getTemplates();
        setTemplates(list);
        const targetCode = preserveCode || selectedCode;
        const found = list.find((item) => item.code === targetCode) ?? list[0] ?? null;
        if (found) {
          setSelectedCode(found.code);
          syncFormFromTemplate(found);
        }
      } catch (err) {
        setError(parseApiError(err, "Không thể tải danh sách biểu mẫu email tự động.").message);
      } finally {
        setLoading(false);
      }
    },
    [selectedCode, syncFormFromTemplate],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTemplates();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  function handleSelectTemplate(code: string) {
    setSelectedCode(code);
    const found = templates.find((t) => t.code === code) ?? null;
    syncFormFromTemplate(found);
  }

  function handleTemplateSelectorKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.nativeEvent.isComposing || templates.length === 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      handleSelectTemplate(templates[(idx + 1) % templates.length].code);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      handleSelectTemplate(templates[(idx - 1 + templates.length) % templates.length].code);
    }
  }

  function handleInsertKey(keyToken: string) {
    const targetRef = activeField === "subject" ? subjectInputRef.current : bodyTextareaRef.current;
    const currentValue = activeField === "subject" ? subject : bodyHtml;
    const setter = activeField === "subject" ? setSubject : setBodyHtml;

    const start = targetRef?.selectionStart ?? currentValue.length;
    const end = targetRef?.selectionEnd ?? currentValue.length;
    const nextValue = currentValue.slice(0, start) + keyToken + currentValue.slice(end);
    setter(nextValue);

    const nextCaret = start + keyToken.length;
    window.requestAnimationFrame(() => {
      const el = activeField === "subject" ? subjectInputRef.current : bodyTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }

  async function handleSaveTemplate(e?: FormEvent) {
    e?.preventDefault();
    if (!selectedTemplate) return;

    if (!subject.trim()) {
      setError("Vui lòng nhập tiêu đề email.");
      subjectInputRef.current?.focus();
      return;
    }

    if (!bodyHtml.trim()) {
      setError("Vui lòng nhập nội dung HTML của email.");
      bodyTextareaRef.current?.focus();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await emailTemplateService.updateTemplate(selectedTemplate.code, {
        isEnabled,
        subject: subject.trim(),
        bodyHtml: bodyHtml.trim(),
      });
      setTemplates((prev) => prev.map((t) => (t.code === updated.code ? updated : t)));
      syncFormFromTemplate(updated);
      toast.success(`Đã lưu biểu mẫu email "${updated.name}".`);
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu biểu mẫu email.").message;
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmReset() {
    if (!selectedTemplate) return;
    setResetting(true);
    setError(null);
    try {
      const reset = await emailTemplateService.resetTemplate(selectedTemplate.code);
      setTemplates((prev) => prev.map((t) => (t.code === reset.code ? reset : t)));
      syncFormFromTemplate(reset);
      setConfirmResetOpen(false);
      toast.success(`Đã khôi phục biểu mẫu "${reset.name}" về mặc định.`);
    } catch (err) {
      const msg = parseApiError(err, "Không thể khôi phục biểu mẫu email mặc định.").message;
      setError(msg);
      toast.error(msg);
      setConfirmResetOpen(false);
    } finally {
      setResetting(false);
    }
  }

  async function handleTestSend(e?: FormEvent) {
    e?.preventDefault();
    if (!selectedTemplate) return;

    const trimmedEmail = testEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setTestFeedback({
        variant: "error",
        message: "Vui lòng nhập địa chỉ email hợp lệ để nhận thử nghiệm.",
      });
      return;
    }

    setSendingTest(true);
    setTestFeedback(null);
    setError(null);
    try {
      const res = await emailTemplateService.testSend(selectedTemplate.code, {
        recipientEmail: trimmedEmail,
      });
      setTestFeedback({ variant: "success", message: res.message });
      toast.success(res.message);
    } catch (err) {
      const msg = parseApiError(err, "Gửi thử email không thành công.").message;
      setTestFeedback({ variant: "error", message: msg });
      toast.error(msg);
    } finally {
      setSendingTest(false);
    }
  }

  const urlKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of selectedTemplate?.availableKeys ?? []) {
      if (item.isUrl) {
        const clean = item.key.replace(/[{}]/g, "").trim().toLowerCase();
        if (clean) set.add(clean);
      }
    }
    return set;
  }, [selectedTemplate]);

  const livePreviewSubject = useMemo(
    () =>
      renderEmailPreview(
        subject,
        selectedTemplate?.sampleData ?? {},
        false,
        urlKeySet,
      ),
    [subject, selectedTemplate, urlKeySet],
  );

  const livePreviewHtml = useMemo(
    () =>
      renderEmailPreview(
        bodyHtml,
        selectedTemplate?.sampleData ?? {},
        true,
        urlKeySet,
      ),
    [bodyHtml, selectedTemplate, urlKeySet],
  );

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-5 xl:grid-cols-12">
        <div className="h-[460px] animate-pulse rounded-md bg-slate-200/60 xl:col-span-6" />
        <div className="h-[460px] animate-pulse rounded-md bg-slate-200/60 xl:col-span-6" />
      </div>
    );
  }

  if (!selectedTemplate) {
    return (
      <div className="px-4 py-12 text-center">
        <p className="font-heading text-sm font-semibold text-slate-900">
          Chưa tải được biểu mẫu email tự động
        </p>
        <div className="mt-3">
          <AdminButton type="button" variant="secondary" size="sm" onClick={() => void loadTemplates()}>
            Thử tải lại
          </AdminButton>
        </div>
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="border-b border-slate-200/75 px-4 py-3 sm:px-5">
          <AlertMessage variant="error" message={error} onClose={() => setError(null)} />
        </div>
      )}

      {/* Thanh chọn biểu mẫu email */}
      <div className="flex flex-col gap-3 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
        <div
          role="tablist"
          aria-label="Chọn biểu mẫu email tự động"
          className="flex flex-col gap-1.5 sm:inline-flex sm:flex-row sm:flex-wrap"
        >
          {templates.map((tpl, idx) => {
            const active = tpl.code === selectedTemplate.code;
            return (
              <button
                key={tpl.code}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTemplate(tpl.code)}
                onKeyDown={(e) => handleTemplateSelectorKeyDown(e, idx)}
                className={`inline-flex min-h-10 items-center justify-between gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:justify-center ${
                  active
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200/90 bg-white/75 text-slate-700 hover:bg-white hover:text-slate-900"
                }`}
              >
                <span>{tpl.name}</span>
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    tpl.isEnabled
                      ? active
                        ? "bg-emerald-300"
                        : "bg-emerald-500"
                      : "bg-slate-400"
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <AdminBadge variant={isEnabled ? "emerald" : "neutral"} dot>
            {isEnabled ? "Đang bật gửi tự động" : "Đang tắt gửi tự động"}
          </AdminBadge>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Cập nhật: {formatDateTime(selectedTemplate.updatedAt)}
          </span>
        </div>
      </div>

      {/* Bố cục 2 cột phẳng ngăn bằng divide-x */}
      <div className="grid grid-cols-1 divide-y divide-slate-200/75 xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        {/* Cột trái: Soạn thảo biểu mẫu & Thanh chèn Key */}
        <form
          onSubmit={(e) => void handleSaveTemplate(e)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSaveTemplate();
            }
          }}
          className="space-y-4 bg-white/35 p-4 sm:p-5 xl:col-span-6"
        >
          {/* Công tắc Bật/Tắt gửi tự động */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Gửi tự động: {selectedTemplate.name}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">{selectedTemplate.description}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              aria-label={`Bật hoặc tắt gửi email ${selectedTemplate.name}`}
              onClick={() => setIsEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
                isEnabled ? "bg-emerald-500" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {/* Thanh chèn Key biểu mẫu động */}
          <div className="space-y-2 border-b border-slate-200/70 pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-slate-800">
                Chèn nhanh Key biểu mẫu (bấm để chèn tại vị trí con trỏ)
              </span>
              <span className="text-[11px] font-medium text-blue-700">
                Đang chọn: {activeField === "subject" ? "Tiêu đề Email" : "Nội dung Email"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedTemplate.availableKeys.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={`${item.label} · Ví dụ: ${item.sampleValue}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleInsertKey(item.key)}
                  className="inline-flex min-h-9 items-center gap-1 rounded border border-blue-200 bg-blue-50/90 px-2.5 py-1 font-mono text-xs font-semibold text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-8"
                >
                  <span aria-hidden="true" className="text-blue-600">
                    +
                  </span>
                  <span>{item.key}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Ô Tiêu đề Email */}
          <div>
            <label
              htmlFor="email-tpl-subject"
              className="mb-1.5 block text-xs font-semibold text-slate-800"
            >
              Tiêu đề Email
            </label>
            <AdminInput
              ref={subjectInputRef}
              id="email-tpl-subject"
              type="text"
              maxLength={250}
              value={subject}
              onFocus={() => setActiveField("subject")}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="[{{PlatformName}}] Tiêu đề thông báo..."
            />
          </div>

          {/* Khung soạn nội dung HTML */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="email-tpl-body"
                className="block text-xs font-semibold text-slate-800"
              >
                Nội dung Email (HTML)
              </label>
              <span className="text-[11px] text-slate-500">
                Tự động mã hóa HTML chống XSS cho các biến văn bản
              </span>
            </div>
            <textarea
              ref={bodyTextareaRef}
              id="email-tpl-body"
              rows={15}
              value={bodyHtml}
              onFocus={() => setActiveField("bodyHtml")}
              onChange={(e) => setBodyHtml(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-slate-200 bg-white/90 px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {/* Chân Form — Đúng thứ tự Button: Secondary trái → Primary ngoài cùng phải */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/75 pt-4 sm:flex-row sm:items-center sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              className="w-full sm:w-auto"
              onClick={() => setConfirmResetOpen(true)}
            >
              Khôi phục mặc định
            </AdminButton>
            <AdminButton
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              className="w-full sm:w-auto"
            >
              Lưu biểu mẫu
            </AdminButton>
          </div>
        </form>

        {/* Cột phải: Xem trước trực tiếp + Gửi thử Email */}
        <div className="flex flex-col justify-between gap-4 bg-white/20 p-4 sm:p-5 xl:col-span-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-sm font-semibold text-slate-900">
                  Xem trước trực tiếp Email (dữ liệu mẫu)
                </h3>
                <p className="text-xs text-slate-600">
                  Các biến {"{{Key}}"} được tự động thay thế tức thì theo dữ liệu mẫu của hệ thống.
                </p>
              </div>
              <AdminBadge variant="amber">Live Preview · Email</AdminBadge>
            </div>

            {/* Tiêu đề đã thay biến */}
            <div className="rounded-md border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-slate-500">Tiêu đề: </span>
              <span className="font-semibold text-slate-900">{livePreviewSubject || "—"}</span>
            </div>

            {/* Iframe sandbox cô lập CSS & chặn script */}
            <div className="overflow-hidden rounded-md border border-slate-200/90 bg-white">
              <iframe
                title={`Xem trước email ${selectedTemplate.name}`}
                sandbox=""
                srcDoc={livePreviewHtml}
                className="h-[460px] w-full bg-slate-50"
              />
            </div>
          </div>

          {/* Khu vực Gửi thử email qua MailKit SMTP */}
          <form
            onSubmit={(e) => void handleTestSend(e)}
            className="space-y-2.5 border-t border-slate-200/75 pt-4"
          >
            <div>
              <label
                htmlFor="email-test-recipient"
                className="block text-xs font-semibold text-slate-800"
              >
                Kiểm tra cấu hình SMTP thực tế (MailKit)
              </label>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Gửi 1 email thử nghiệm kèm dữ liệu mẫu (lưu biểu mẫu trước nếu muốn gửi nội dung vừa sửa).
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <AdminInput
                id="email-test-recipient"
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="Nhập email quản trị viên để nhận thử..."
                className="w-full sm:flex-1"
              />
              <AdminButton
                type="submit"
                variant="secondary"
                size="md"
                loading={sendingTest}
                className="w-full shrink-0 sm:w-auto"
              >
                Gửi thử email
              </AdminButton>
            </div>

            {testFeedback && (
              <AlertMessage
                variant={testFeedback.variant}
                message={testFeedback.message}
                onClose={() => setTestFeedback(null)}
              />
            )}
          </form>
        </div>
      </div>

      <AdminConfirmDialog
        open={confirmResetOpen}
        title="Khôi phục biểu mẫu email mặc định?"
        description={`Toàn bộ tiêu đề và nội dung HTML tùy chỉnh của biểu mẫu "${selectedTemplate.name}" sẽ được khôi phục về bản mặc định chuẩn English Lab AI.`}
        confirmLabel="Khôi phục mặc định"
        variant="primary"
        loading={resetting}
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </>
  );
}
