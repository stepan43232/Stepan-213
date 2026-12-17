const API = 'https://dummyjson.com/products';
const LIMIT = 10;

const $ = (selector) => document.querySelector(selector);
const els = {
  list: $('#list'), status: $('#status'), catStatus: $('#catStatus'), loadMore: $('#loadMore'),
  search: $('#search'), category: $('#category'), sort: $('#sort'), favOnly: $('#favOnly'), reset: $('#reset'),
  form: $('#addForm'), formStatus: $('#formStatus'),
  overlay: $('#overlay'), modalClose: $('#modalClose'), modalBody: $('#modalBody'),
};

const state = {
  items: [], local: [], favorites: [],
  total: 0, mode: 'all', loading: false, error: '', retry: null,
  requestId: 0, modalId: 0,
};

/* ---------- localStorage ---------- */
function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.error(e); }
}

/* ---------- API ---------- */
async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function buildUrl(skip) {
  if (state.mode === 'search') return `${API}/search?q=${encodeURIComponent(els.search.value.trim())}&limit=0`;
  if (state.mode === 'category') return `${API}/category/${encodeURIComponent(els.category.value)}?limit=0`;
  return `${API}?limit=${LIMIT}&skip=${skip}`;
}

async function loadProducts(append = false) {
  const id = ++state.requestId;
  if (!append) { state.items = []; state.total = 0; }
  state.loading = true;
  state.error = '';
  render();
  try {
    const data = await request(buildUrl(append ? state.items.length : 0));
    if (id !== state.requestId) return; // пришёл устаревший ответ
    state.items = append ? state.items.concat(data.products) : data.products;
    state.total = data.total;
  } catch (e) {
    if (id !== state.requestId) return;
    state.error = `Не удалось загрузить товары: ${e.message}`;
    state.retry = () => loadProducts(append);
  }
  state.loading = false;
  render();
}

async function loadCategories() {
  els.catStatus.replaceChildren();
  try {
    const categories = await request(`${API}/category-list`);
    for (const select of [els.category, els.form.elements.category]) {
      categories.forEach((name) => select.append(new Option(name, name)));
    }
  } catch (e) {
    showError(els.catStatus, `Не удалось загрузить категории: ${e.message}`, loadCategories);
  }
}

/* ---------- отрисовка ---------- */
function createEl(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function showError(container, message, retry) {
  const button = createEl('button', 'Повторить');
  button.type = 'button';
  button.addEventListener('click', retry);
  container.replaceChildren(createEl('p', message, 'error'), button);
}

const isFavorite = (id) => state.favorites.some((p) => p.id === id);

function matchesFilter(product) {
  if (state.mode === 'search') return product.title.toLowerCase().includes(els.search.value.trim().toLowerCase());
  if (state.mode === 'category') return product.category === els.category.value;
  return true;
}

function sortProducts(products) {
  if (!els.sort.value) return products;
  const [key, order] = els.sort.value.split('-');
  const dir = order === 'asc' ? 1 : -1;
  const value = (p) => p[key] ?? dir * Infinity; // без значения — в конец
  return [...products].sort((a, b) => (value(a) - value(b)) * dir);
}

function visibleProducts() {
  if (els.favOnly.checked) return sortProducts(state.favorites.filter(matchesFilter));
  return sortProducts([...state.local.filter(matchesFilter), ...state.items]);
}

function createCard(product) {
  const card = createEl('article', undefined, 'card');
  card.dataset.id = product.id;
  if (product.thumbnail) {
    const img = createEl('img');
    img.src = product.thumbnail;
    img.alt = product.title;
    card.append(img);
  }
  card.append(
    createEl('h3', product.title),
    createEl('p', `Категория: ${product.category}`),
    createEl('p', `Цена: $${product.price}`),
    createEl('p', `Рейтинг: ${product.rating ?? '—'}`),
    createEl('button', isFavorite(product.id) ? '★ В избранном' : 'В избранное', 'fav'),
  );
  return card;
}

function render() {
  const products = visibleProducts();
  const fav = els.favOnly.checked;
  els.list.replaceChildren(...products.map(createCard));

  els.status.replaceChildren();
  if (!fav && state.loading) els.status.textContent = 'Загрузка...';
  else if (!fav && state.error) showError(els.status, state.error, state.retry);
  else if (!products.length) els.status.textContent = 'Ничего не найдено';

  els.loadMore.hidden = fav || state.loading || Boolean(state.error)
    || state.mode !== 'all' || state.items.length >= state.total;
}

/* ---------- модальное окно ---------- */
const findProduct = (id) =>
  [...state.local, ...state.items, ...state.favorites].find((p) => p.id === id);

function renderDetails(p) {
  els.modalBody.replaceChildren(
    createEl('h2', p.title),
    createEl('p', p.description),
    createEl('p', `Бренд: ${p.brand || '—'}`),
    createEl('p', `Остаток: ${p.stock ?? '—'}`),
    createEl('p', `Цена: $${p.price}`),
    createEl('p', `Рейтинг: ${p.rating ?? '—'}`),
  );
}

async function openModal(id) {
  const requestId = ++state.modalId;
  els.overlay.hidden = false;
  const product = findProduct(id);
  if (product?.local) { renderDetails(product); return; }
  els.modalBody.textContent = 'Загрузка...';
  try {
    const data = await request(`${API}/${id}`);
    if (requestId === state.modalId) renderDetails(data);
  } catch (e) {
    if (requestId === state.modalId) {
      showError(els.modalBody, `Не удалось загрузить товар: ${e.message}`, () => openModal(id));
    }
  }
}

function closeModal() {
  state.modalId++;
  els.overlay.hidden = true;
}

/* ---------- избранное и форма ---------- */
function toggleFavorite(id) {
  state.favorites = isFavorite(id)
    ? state.favorites.filter((p) => p.id !== id)
    : [...state.favorites, findProduct(id)];
  writeStorage('favorites', state.favorites);
  render();
}

function validate({ title, price, category, description }) {
  const errors = {};
  if (title.length < 3) errors.title = 'Название: минимум 3 символа';
  if (!(price > 0)) errors.price = 'Цена должна быть больше 0';
  if (!category) errors.category = 'Выберите категорию';
  if (description.length < 10) errors.description = 'Описание: минимум 10 символов';
  return errors;
}

function showFieldErrors(errors) {
  els.form.querySelectorAll('.error').forEach((el) => {
    el.textContent = errors[el.dataset.for] || '';
  });
}

async function addProduct(event) {
  event.preventDefault();
  const fields = els.form.elements;
  const payload = {
    title: fields.title.value.trim(),
    price: Number(fields.price.value),
    category: fields.category.value,
    description: fields.description.value.trim(),
  };
  const errors = validate(payload);
  showFieldErrors(errors);
  els.formStatus.textContent = '';
  if (Object.keys(errors).length) return;

  const button = els.form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const data = await request(`${API}/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    state.local.unshift({ ...payload, ...data, id: Date.now(), local: true });
    writeStorage('added', state.local);
    els.form.reset();
    els.formStatus.textContent = 'Товар добавлен';
    els.favOnly.checked = false;
    els.sort.value = '';
    if (state.mode === 'all') render(); else resetFilters();
  } catch (e) {
    els.formStatus.textContent = `Не удалось добавить товар: ${e.message}`;
  } finally {
    button.disabled = false;
  }
}

/* ---------- события ---------- */
function debounce(fn, delay) {
  let timer;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(fn, delay); };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

const onSearch = debounce(() => {
  els.category.value = '';
  state.mode = els.search.value.trim() ? 'search' : 'all';
  loadProducts();
}, 400);

function onCategory() {
  onSearch.cancel();
  els.search.value = '';
  state.mode = els.category.value ? 'category' : 'all';
  loadProducts();
}

function resetFilters() {
  els.category.value = '';
  els.sort.value = '';
  els.favOnly.checked = false;
  onCategory();
}

function onListClick(event) {
  const card = event.target.closest('.card');
  if (!card) return;
  const id = Number(card.dataset.id);
  if (event.target.closest('.fav')) toggleFavorite(id);
  else openModal(id);
}

function bindEvents() {
  els.list.addEventListener('click', onListClick);
  els.search.addEventListener('input', onSearch);
  els.category.addEventListener('change', onCategory);
  els.sort.addEventListener('change', render);
  els.favOnly.addEventListener('change', render);
  els.reset.addEventListener('click', resetFilters);
  els.loadMore.addEventListener('click', () => loadProducts(true));
  els.form.addEventListener('submit', addProduct);
  els.modalClose.addEventListener('click', closeModal);
  els.overlay.addEventListener('click', (e) => { if (e.target === els.overlay) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
}

function init() {
  state.local = readStorage('added');
  state.favorites = readStorage('favorites');
  bindEvents();
  loadCategories();
  loadProducts();
}

init();
