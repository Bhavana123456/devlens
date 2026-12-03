export async function load(name: string) {
  return import(name); // cannot be resolved statically
}
