type BridgeError = {
  message: string;
  parameters?: { code?: string };
  type?: string;
};
type TelegramApp = {
  initData: string;
  ready(): void;
  expand(): void;
  colorScheme: "light" | "dark";
  contentSafeAreaInset?: { top: number; bottom: number };
  onEvent(name: string, handler: () => void): void;
  offEvent(name: string, handler: () => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(fn: () => void): void;
    offClick(fn: () => void): void;
  };
  Serverless?: {
    call(
      name: string,
      input: object,
      cb: (error: BridgeError | null, result: unknown) => void,
    ): void;
  };
};
declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramApp };
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public code = "UNAVAILABLE",
  ) {
    super(message);
  }
}
export const bridge = () => window.Telegram?.WebApp;
export const inTelegram = () =>
  Boolean(bridge()?.initData && bridge()?.Serverless);

export function call<T>(name: string, input: object = {}): Promise<T> {
  const sdk = bridge()?.Serverless;
  if (!sdk || !bridge()?.initData)
    return Promise.reject(
      new ApiError("Vui lòng mở Tino từ Telegram.", "UNAUTHORIZED"),
    );
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new ApiError("Kết nối quá lâu. Vui lòng thử lại.")),
      25000,
    );
    sdk.call(name, input, (error, result) => {
      window.clearTimeout(timer);
      if (error)
        reject(
          new ApiError(
            error.message || "Không thể xử lý yêu cầu.",
            error.parameters?.code || error.type,
          ),
        );
      else resolve(result as T);
    });
  });
}

export type Wallet = {
  id: string;
  name: string;
  description: string | null;
  type: string;
  currency: string;
};
export type Expense = {
  id: string;
  title: string;
  description: string | null;
  total_amount: number | string;
  currency: string;
  expense_date: string;
  payer_name: string;
};
export type ExpensePage = {
  expenses: Expense[];
  total: number | string;
  count: number;
  totals_by_currency?: { currency: string; amount: number | string }[];
};
export type WalletList = { wallets: Wallet[]; user: { display_name: string } };

export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
