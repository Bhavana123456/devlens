import { formatDate } from "../src/lib/date.js";

export const ok = formatDate(new Date(0)) === "1970-01-01";
