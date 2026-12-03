import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Link2,
  LoaderCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  Users,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { formatDate } from "@tino/shared/format";
import logo from "../../web/public/images/tino-icon.png";
import {
  ApiError,
  bridge,
  call,
  inTelegram,
  today,
  type ExpensePage,
  type Wallet,
  type WalletList,
} from "./telegram";
import "./style.css";

const money = (value: number | string, currency: string) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value));
const preview =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("preview") === "1";
const demoWallets: Wallet[] = [
  {
    id: "demo-room",
    name: "Nhà của chúng mình",
    description: "Những khoản chi cùng nhau",
    type: "shared",
    currency: "VND",
  },
  {
    id: "demo-personal",
    name: "Ví cá nhân",
    description: "Chi tiêu mỗi ngày",
    type: "personal",
    currency: "VND",
  },
];
const demoPage: ExpensePage = {
  total: 1285000,
  count: 3,
  expenses: [
    {
      id: "a",
      title: "Đi chợ cuối tuần",
      total_amount: 385000,
      currency: "VND",
      expense_date: today(),
      payer_name: "Minh",
      description: "Rau, thịt và đồ dùng trong nhà",
    },
    {
      id: "b",
      title: "Tiền điện",
      total_amount: 650000,
      currency: "VND",
      expense_date: today(),
      payer_name: "Lộc",
      description: null,
    },
    {
      id: "c",
      title: "Bữa tối cùng nhau",
      total_amount: 250000,
      currency: "VND",
      expense_date: today(),
      payer_name: "Minh",
      description: null,
    },
  ],
};
async function request<T>(name: string, input: object = {}): Promise<T> {
  if (!preview) return call<T>(name, input);
  await new Promise((resolve) => setTimeout(resolve, 350));
  if (name === "listWallets")
    return { wallets: demoWallets, user: { display_name: "Minh" } } as T;
  if (name === "listExpenses") return structuredClone(demoPage) as T;
  throw new ApiError("Bản xem thử không ghi dữ liệu.");
}

function IconButton({
  label,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      className="icon-button"
      type="button"
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </button>
  );
}
function Loading() {
  return (
    <div role="status" aria-label="Đang tải" className="skeleton-list">
      {[0, 1, 2].map((i) => (
        <div className="skeleton" key={i} />
      ))}
    </div>
  );
}
function ErrorNotice({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div className="notice" role="alert">
      <CircleAlert size={20} />
      <div>
        <p>{message}</p>
        {retry && (
          <button className="text-button" onClick={retry}>
            <RefreshCw size={15} />
            Thử lại
          </button>
        )}
      </div>
    </div>
  );
}

function LinkAccount({ onLinked }: { onLinked: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="connection">
      <div className="empty-icon">
        <Link2 />
      </div>
      <h2>Liên kết tài khoản Tino</h2>
      <p>Nhập mã liên kết Telegram từ tài khoản Tino của bạn.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await call("linkAccount", { code: code.trim() });
            onLinked();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="link-code">Mã liên kết</label>
        <input
          id="link-code"
          autoComplete="off"
          maxLength={64}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {error && <ErrorNotice message={error} />}
        <button className="primary" disabled={busy || !code.trim()}>
          {busy ? (
            <LoaderCircle className="spin" size={18} />
          ) : (
            <Link2 size={18} />
          )}
          Liên kết
        </button>
      </form>
    </section>
  );
}

type Draft = {
  title: string;
  amount: string;
  description: string;
  date: string;
};
type Submission = {
  wallet_id: string;
  request_id: string;
  title: string;
  total_amount: number;
  description: string;
  expense_date: string;
};
function ExpenseForm({
  wallet,
  name,
  close,
  onSaved,
}: {
  wallet: Wallet;
  name: string;
  close: () => void;
  onSaved: () => void;
}) {
  const key = `tino-miniapp-pending:${wallet.id}`;
  const [pending, setPending] = useState<Submission | null>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || "null");
      return value?.wallet_id === wallet.id ? value : null;
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState<Draft>({
    title: "",
    amount: "",
    description: "",
    date: today(),
  });
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const update = (field: keyof Draft, value: string) =>
    setDraft((d) => ({ ...d, [field]: value }));
  const candidate = pending || {
    wallet_id: wallet.id,
    request_id: "",
    title: draft.title.trim(),
    total_amount: Number(draft.amount),
    description: draft.description.trim(),
    expense_date: draft.date,
  };
  const isReview = review || !!pending;
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    const data = pending || { ...candidate, request_id: crypto.randomUUID() };
    // Keep the exact payload/key after timeout or reload. Never silently start
    // a second expense while the first request may have committed remotely.
    try {
      sessionStorage.setItem(key, JSON.stringify(data));
    } catch {
      setError(
        "Không thể giữ trạng thái yêu cầu trên thiết bị. Vui lòng thử lại.",
      );
      setBusy(false);
      submitting.current = false;
      return;
    }
    setPending(data);
    try {
      await request("createExpense", data);
      sessionStorage.removeItem(key);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }
  return (
    <dialog
      ref={dialog}
      className="expense-dialog"
      aria-labelledby="form-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="dialog-head">
        <h2 id="form-title">
          {isReview ? "Xác nhận chi tiêu" : "Thêm chi tiêu"}
        </h2>
        <IconButton label="Đóng" disabled={busy} onClick={close}>
          <X size={21} />
        </IconButton>
      </div>
      <div className="wallet-caption">
        <WalletIcon size={16} />
        {wallet.name}
      </div>
      {!isReview ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !draft.title.trim() ||
              !Number.isFinite(Number(draft.amount)) ||
              Number(draft.amount) <= 0 ||
              Number(draft.amount) >= 1e12
            ) {
              setError("Vui lòng nhập tên khoản chi và số tiền hợp lệ.");
              return;
            }
            setError("");
            setReview(true);
          }}
        >
          <label htmlFor="expense-title">Khoản chi</label>
          <input
            autoFocus
            id="expense-title"
            placeholder="Ví dụ: Đi chợ"
            required
            maxLength={200}
            value={draft.title}
            onChange={(e) => update("title", e.target.value)}
          />
          <label htmlFor="amount">Số tiền · {wallet.currency}</label>
          <input
            id="amount"
            inputMode="decimal"
            type="number"
            min="0.01"
            max="999999999999.99"
            step={wallet.currency === "VND" ? "1" : "0.01"}
            placeholder="0"
            required
            value={draft.amount}
            onChange={(e) => update("amount", e.target.value)}
          />
          <label htmlFor="expense-date">Ngày chi tiêu</label>
          <input
            id="expense-date"
            type="date"
            required
            value={draft.date}
            onChange={(e) => update("date", e.target.value)}
          />
          <label htmlFor="description">
            Ghi chú <span>(không bắt buộc)</span>
          </label>
          <textarea
            id="description"
            rows={2}
            maxLength={2000}
            value={draft.description}
            onChange={(e) => update("description", e.target.value)}
          />
          <div className="payment-info">
            <span>Người trả</span>
            <strong>{name}</strong>
          </div>
          <div className="payment-info">
            <span>Chia chi tiêu</span>
            <strong>
              {wallet.type === "personal" ? "Cá nhân" : "Chia đều"}
            </strong>
          </div>
          {error && <ErrorNotice message={error} />}
          <button className="primary" type="submit">
            Tiếp tục
            <ArrowRight size={18} />
          </button>
        </form>
      ) : (
        <div>
          <div className="review-amount">
            {money(candidate.total_amount, wallet.currency)}
          </div>
          <h3 className="review-title">{candidate.title}</h3>
          <dl className="review-details">
            <div>
              <dt>Ví</dt>
              <dd>{wallet.name}</dd>
            </div>
            <div>
              <dt>Ngày</dt>
              <dd>{formatDate(candidate.expense_date)}</dd>
            </div>
            <div>
              <dt>Người trả</dt>
              <dd>{name}</dd>
            </div>
            <div>
              <dt>Phân chia</dt>
              <dd>{wallet.type === "personal" ? "Cá nhân" : "Chia đều"}</dd>
            </div>
            {candidate.description && (
              <div>
                <dt>Ghi chú</dt>
                <dd>{candidate.description}</dd>
              </div>
            )}
          </dl>
          {error && <ErrorNotice message={error} />}
          {pending && !busy && (
            <p className="muted pending-note">
              Yêu cầu đang chờ kết quả. Thử lại để kiểm tra và hoàn tất khoản
              chi này.
            </p>
          )}
          <button className="primary" disabled={busy} onClick={submit}>
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <Check size={18} />
            )}
            {busy ? "Đang lưu…" : pending ? "Thử lại yêu cầu" : "Xác nhận lưu"}
          </button>
          {!pending && (
            <button className="secondary" onClick={() => setReview(false)}>
              Chỉnh sửa
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}

function App() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Wallet | null>(null);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ExpensePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [linkRequired, setLinkRequired] = useState(false);
  const [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState("");
  const available = preview || inTelegram();
  const back = useCallback(() => {
    setAdding(false);
    setSelected(null);
    setPage(0);
    setError("");
  }, []);
  useEffect(() => {
    const sdk = bridge();
    if (!sdk) return;
    sdk.ready();
    sdk.expand();
    const theme = () => {
      document.documentElement.dataset.theme = sdk.colorScheme;
      document.documentElement.style.setProperty(
        "--content-top",
        `${sdk.contentSafeAreaInset?.top || 0}px`,
      );
      document.documentElement.style.setProperty(
        "--content-bottom",
        `${sdk.contentSafeAreaInset?.bottom || 0}px`,
      );
    };
    theme();
    sdk.onEvent("themeChanged", theme);
    sdk.onEvent("contentSafeAreaChanged", theme);
    return () => {
      sdk.offEvent("themeChanged", theme);
      sdk.offEvent("contentSafeAreaChanged", theme);
    };
  }, []);
  useEffect(() => {
    const button = bridge()?.BackButton;
    if (selected) {
      button?.show();
      button?.onClick(back);
    } else button?.hide();
    return () => button?.offClick(back);
  }, [selected, back]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let active = true;
    if (!available) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    if (selected) setData(null);
    const load = selected
      ? request<ExpensePage>("listExpenses", {
          wallet_id: selected.id,
          month,
          page,
        }).then((result) => {
          if (active) setData(result);
        })
      : request<WalletList>("listWallets").then((result) => {
          if (active) {
            setWallets(result.wallets);
            setName(result.user.display_name);
            setLinkRequired(false);
          }
        });
    load
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.code === "ACCOUNT_NOT_LINKED")
          setLinkRequired(true);
        else setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [available, selected, month, page, revision]);
  const retry = () => setRevision((v) => v + 1);
  function changeMonth(delta: number) {
    const [y, m] = month.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(date.toISOString().slice(0, 7));
    setPage(0);
  }
  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <img src={logo} alt="" />
          <span>Tino</span>
        </div>
        <span className="header-label">
          {preview ? "Bản xem thử" : "Chi tiêu của bạn"}
        </span>
      </header>
      <main>
        {!available ? (
          <section className="connection">
            <div className="empty-icon">
              <WalletIcon />
            </div>
            <h1>Tino trên Telegram</h1>
            <p>Vui lòng mở Mini App từ bot Tino trong Telegram.</p>
          </section>
        ) : linkRequired ? (
          <LinkAccount onLinked={retry} />
        ) : (
          <>
            <div className="page-heading">
              <div>
                {selected && (
                  <button className="back-link" onClick={back}>
                    <ArrowLeft size={16} />
                    Các ví
                  </button>
                )}
                <p className="eyebrow">
                  {selected
                    ? selected.type === "personal"
                      ? "Ví cá nhân"
                      : "Ví nhóm"
                    : `Xin chào${name ? `, ${name}` : ""}`}
                </p>
                <h1>{selected ? selected.name : "Ví của bạn"}</h1>
              </div>
              <IconButton label="Làm mới" disabled={loading} onClick={retry}>
                <RefreshCw size={19} className={loading ? "spin" : ""} />
              </IconButton>
            </div>
            {selected ? (
              <>
                <section className="month-summary">
                  <div className="month-control">
                    <CalendarDays size={18} />
                    <IconButton
                      label="Tháng trước"
                      disabled={loading}
                      onClick={() => changeMonth(-1)}
                    >
                      <ChevronLeft size={18} />
                    </IconButton>
                    <label className="month-input">
                      <span className="sr-only">Tháng chi tiêu</span>
                      <input
                        type="month"
                        value={month}
                        onChange={(e) => {
                          if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) {
                            setMonth(e.target.value);
                            setPage(0);
                          }
                        }}
                      />
                    </label>
                    <IconButton
                      label="Tháng sau"
                      disabled={loading}
                      onClick={() => changeMonth(1)}
                    >
                      <ChevronRight size={18} />
                    </IconButton>
                  </div>
                  <p className="muted">Tổng chi tiêu tháng</p>
                  <div className="total">
                    {loading || !data
                      ? "—"
                      : data.totals_by_currency?.length
                        ? data.totals_by_currency.map((total) => (
                            <div key={total.currency}>
                              {money(total.amount, total.currency)}
                            </div>
                          ))
                        : money(data.total, selected.currency)}
                  </div>
                  <span className="summary-count">
                    {data ? `${data.count} khoản chi` : "Đang cập nhật"}
                  </span>
                </section>
                <div className="section-heading">
                  <h2>Chi tiêu</h2>
                  <button
                    className="add-button"
                    onClick={() => setAdding(true)}
                  >
                    <Plus size={17} />
                    Thêm
                  </button>
                </div>
                {error ? (
                  <ErrorNotice message={error} retry={retry} />
                ) : loading ? (
                  <Loading />
                ) : !data?.expenses.length ? (
                  <div className="empty">
                    <ReceiptText size={30} />
                    <h3>Chưa có chi tiêu</h3>
                    <p>Tháng này chưa có khoản chi nào.</p>
                    <button
                      className="text-button"
                      onClick={() => setAdding(true)}
                    >
                      <Plus size={16} />
                      Thêm chi tiêu
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="expense-list">
                      {data.expenses.map((expense) => (
                        <article className="expense-row" key={expense.id}>
                          <div className="row-icon">
                            <ReceiptText size={20} />
                          </div>
                          <div className="expense-info">
                            <h3>{expense.title}</h3>
                            <p>
                              {formatDate(expense.expense_date)}
                              {selected.type !== "personal" && (
                                <> · {expense.payer_name}</>
                              )}
                            </p>
                            {expense.description && (
                              <p className="expense-note">
                                {expense.description}
                              </p>
                            )}
                          </div>
                          <strong className="expense-amount">
                            {money(expense.total_amount, expense.currency)}
                          </strong>
                        </article>
                      ))}
                    </div>
                    {data.count > 20 && (
                      <nav className="pagination" aria-label="Phân trang">
                        <IconButton
                          label="Trang trước"
                          disabled={page === 0}
                          onClick={() => setPage((v) => v - 1)}
                        >
                          <ChevronLeft size={18} />
                        </IconButton>
                        <span>
                          {page + 1} / {Math.ceil(data.count / 20)}
                        </span>
                        <IconButton
                          label="Trang sau"
                          disabled={(page + 1) * 20 >= data.count}
                          onClick={() => setPage((v) => v + 1)}
                        >
                          <ChevronRight size={18} />
                        </IconButton>
                      </nav>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <div className="section-heading">
                  <h2>Tất cả ví</h2>
                  <span className="muted">
                    {loading ? "—" : wallets.length}
                  </span>
                </div>
                {error ? (
                  <ErrorNotice message={error} retry={retry} />
                ) : loading ? (
                  <Loading />
                ) : wallets.length ? (
                  <div className="wallet-list">
                    {wallets.map((wallet) => (
                      <button
                        className="wallet-row"
                        key={wallet.id}
                        onClick={() => {
                          setSelected(wallet);
                          setPage(0);
                        }}
                      >
                        <span
                          className={`row-icon ${wallet.type === "personal" ? "personal" : ""}`}
                        >
                          {wallet.type === "personal" ? (
                            <WalletIcon size={22} />
                          ) : (
                            <Users size={22} />
                          )}
                        </span>
                        <span className="wallet-info">
                          <strong>{wallet.name}</strong>
                          <span>
                            {wallet.description ||
                              (wallet.type === "personal"
                                ? "Ví cá nhân"
                                : "Ví nhóm")}
                          </span>
                        </span>
                        <span className="currency-tag">{wallet.currency}</span>
                        <ChevronRight size={18} className="muted" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    <WalletIcon size={30} />
                    <h3>Bạn chưa có ví</h3>
                    <p>Tạo ví hoặc tham gia ví trên Tino để bắt đầu.</p>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
      <footer className="app-footer">
        <span className="footer-dot" />
        Tino · Gọn từng khoản chi
      </footer>
      {adding && selected && (
        <ExpenseForm
          wallet={selected}
          name={name}
          close={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            setPage(0);
            retry();
            setToast("Đã lưu chi tiêu");
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
