import { formatDate } from "../lib/date.js";

export function About() {
  return <p>{formatDate(new Date())}</p>;
}
