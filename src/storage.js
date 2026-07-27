// No Claude, window.storage é fornecido pelo runtime dos artifacts.
// Aqui ele é recriado em cima do localStorage, com a mesma assinatura,
// para o App.jsx não precisar de nenhuma alteração.
const chave = (k) => `regua:${k}`;

window.storage = {
  async get(k) {
    const v = localStorage.getItem(chave(k));
    if (v === null) throw new Error(`chave não encontrada: ${k}`);
    return { key: k, value: v, shared: false };
  },
  async set(k, value) {
    localStorage.setItem(chave(k), String(value));
    return { key: k, value: String(value), shared: false };
  },
  async delete(k) {
    localStorage.removeItem(chave(k));
    return { key: k, deleted: true, shared: false };
  },
  async list(prefix = "") {
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith("regua:"))
      .map((k) => k.slice(6))
      .filter((k) => k.startsWith(prefix));
    return { keys, prefix, shared: false };
  }
};
