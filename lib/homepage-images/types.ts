export type HomepageUploadItemResult = {
  fileName: string;
  status: "uploaded" | "failed";
  message: string;
};

export type HomepageSector = "tourism" | "hospitality" | "aviation";

export type HomepageUploadActionState = {
  submitted: boolean;
  message: string;
  items: HomepageUploadItemResult[];
};

export const initialHomepageUploadState: HomepageUploadActionState = {
  submitted: false,
  message: "",
  items: [],
};

export type HomepageReadinessStatus =
  | "ready"
  | "missing"
  | "misconfigured"
  | "unverified";

export type HomepageReadinessCheck = {
  key: string;
  label: string;
  status: HomepageReadinessStatus;
  detail: string;
  action: string;
};
