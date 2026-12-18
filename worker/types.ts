export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface WebPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeys;
}

export interface StoredSubscriptionRecord {
  subscription: WebPushSubscription;
  timeZone: string;
  preferredHour: number;
  lastNotifiedDateKey: string | null;
  updatedAt: string;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
  dateKey: string;
  puzzleNumber: number;
}

export interface PushKvListResult {
  keys: Array<{ name: string }>;
  list_complete: boolean;
  cursor?: string;
}

export interface PushKvNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    cursor?: string;
    limit?: number;
  }): Promise<PushKvListResult>;
}

export interface ScheduledController {
  scheduledTime: number;
  cron: string;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerEnv {
  PUSH_SUBSCRIPTIONS?: PushKvNamespace;
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  ALLOWED_ORIGINS?: string;
}
