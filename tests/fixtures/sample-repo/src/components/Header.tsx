import { formatDate } from "../lib/index.js";

export function Header() {
  return <h1>{formatDate(new Date())}</h1>;
}
