"use strict";

const telegram = window.Telegram?.WebApp;

let products = [];
let shops = [];
let priorityProducts = [];

const API_BASE_URL =
    "https://dev-api.via-r-order.com";

// Use stable codes shared with the server. A new return requires an explicit reason.
const RETURN_REASON_OPTIONS = [
    ["expired", "Прострочений термін"],
    ["near_expiry", "Наближається завершення терміну"],
    ["unsold", "Не реалізовано / надлишок"],
    ["quality", "Проблема з якістю"],
    ["damaged", "Пошкоджена упаковка"],
    ["wrong_delivery", "Помилка замовлення / доставки"],
    ["other", "Інша причина"]
];
function validReturnReason(value) {
    return RETURN_REASON_OPTIONS.some(([code]) => code === value);
}

let viarOrderSending = false;
let pendingOrderSubmissions = {};


const ADMIN_TELEGRAM_IDS = [
    564525966,
    587588909
];


const productGroups = [
    "Все",
    "Тарасівські ковбаси",
    "КБК",
    "Крупельницькі ковбаси",
    "Молочна продукція",
    "Чипси курячі",
    "Снеки",
    "Домашня продукція"
];

const state = {
    activeMode: "order",
    selectedCategory: "Все",
    invoiceForm: "2",
    productSearchQuery: "",
    drawerMode: "order",
    orderCart: [],
    returnCart: []
};

const elements = {
    cartTitle: document.getElementById("cartTitle"),
    totalPrice: document.getElementById("totalPrice"),
    userName: document.getElementById("userName"),
    productSearch: document.getElementById("productSearch"),
    categories: document.getElementById("categories"),
    productsList: document.getElementById("productsList"),
    productsCount: document.getElementById("productsCount"),
    cartList: document.getElementById("cartList"),
    emptyCart: document.getElementById("emptyCart"),
    cartBadge: document.getElementById("cartBadge"),
    totalPositions: document.getElementById("totalPositions"),
    totalQuantity: document.getElementById("totalQuantity"),
    clearCartButton: document.getElementById("clearCartButton"),
    sendOrderButton: document.getElementById("sendOrderButton"),
    orderComment: document.getElementById("orderComment"),
    toast: document.getElementById("toast"),
    orderComment: document.getElementById("orderComment"),
    priorityProductsSection:
    document.getElementById("priorityProductsSection"),

priorityProductsButton:
    document.getElementById("priorityProductsButton"),

priorityProductsCount:
    document.getElementById("priorityProductsCount"),

priorityDrawer:
    document.getElementById("priorityDrawer"),

priorityDrawerOverlay:
    document.getElementById("priorityDrawerOverlay"),

priorityDrawerClose:
    document.getElementById("priorityDrawerClose"),

priorityProductsList:
    document.getElementById("priorityProductsList"),

priorityProductsEmpty:
    document.getElementById("priorityProductsEmpty"),
    
toast: document.getElementById("toast"),

productModal:
    document.getElementById("productModal"),

productModalOverlay:
    document.getElementById("productModalOverlay"),

productModalClose:
    document.getElementById("productModalClose"),

productModalImage:
    document.getElementById("productModalImage"),

productImageLoading:
    document.getElementById("productImageLoading"),

productModalName:
    document.getElementById("productModalName"),

productModalArticle:
    document.getElementById("productModalArticle"),

productModalPrice:
    document.getElementById("productModalPrice"),

productModalWeight:
    document.getElementById("productModalWeight"),

productModalAvailability:
    document.getElementById("productModalAvailability"),

floatingCartButton:
    document.getElementById("floatingCartButton"),

floatingCartCount:
    document.getElementById("floatingCartCount"),

cartSection:
    document.getElementById("cartSection"),
    cartDrawer:
    document.getElementById("cartDrawer"),

cartDrawerOverlay:
    document.getElementById("cartDrawerOverlay"),

cartDrawerClose:
    document.getElementById("cartDrawerClose"),

drawerCartList:
    document.getElementById("drawerCartList"),

drawerEmptyCart:
    document.getElementById("drawerEmptyCart"),

drawerOrderCount:
    document.getElementById("drawerOrderCount"),

drawerReturnCount:
    document.getElementById("drawerReturnCount"),

drawerCartSummary:
    document.getElementById("drawerCartSummary"),

drawerPositions:
    document.getElementById("drawerPositions"),

drawerQuantity:
    document.getElementById("drawerQuantity"),

drawerTotalPrice:
    document.getElementById("drawerTotalPrice"),

drawerSendButton:
    document.getElementById("drawerSendButton"),
    shopSearch:
    document.getElementById("shopSearch"),

shopSearchResults:
    document.getElementById("shopSearchResults"),

selectedShopId:
    document.getElementById("selectedShopId"),

selectedShopCard:
    document.getElementById("selectedShopCard"),

selectedShopName:
    document.getElementById("selectedShopName"),

selectedShopAddress:
    document.getElementById("selectedShopAddress"),

clearSelectedShopButton:
    document.getElementById(
        "clearSelectedShopButton"
    ),

drawerTotalTitle:
    document.getElementById("drawerTotalTitle"),   
    
drawerTotalPrice:
    document.getElementById("drawerTotalPrice"),

largeTextToggle:
    document.getElementById("largeTextToggle"),

historyButton:
    document.getElementById(
        "historyButton"
    ),

historyContainer:
    document.getElementById(
        "historyContainer"
    ),    
    
};
    

function getActiveCart() {
    return state.activeMode === "return"
        ? state.returnCart
        : state.orderCart;
}

function getActiveModeTitle() {
    return state.activeMode === "return"
        ? "возврат"
        : "заказ";
}

function getAllItemsCount() {
    return (
        state.orderCart.length +
        state.returnCart.length
    );
}

async function loadCurrentStocks() {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/stocks?v=${Date.now()}`,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Ошибка загрузки остатков: ${response.status}`
            );
        }

        const stocks = await response.json();

        console.log(
            "Остатки с API:",
            stocks
        );

        products.forEach(product => {
            const article =
                String(product.article).trim();

            const stockInfo =
                stocks[article];

            if (!stockInfo) {
                return;
            }

            product.stock =
                Number(stockInfo.stock);

            product.stockUnit =
                stockInfo.unit ||
                product.unit1C ||
                "кг";
        });

        console.log(
            "Остатки применены"
        );
    } catch (error) {
        console.error(
            "Ошибка loadCurrentStocks:",
            error
        );
    }
}

initializeApp();

async function initializeApp() {
    loadCart();
    initializeTelegram();
    loadMyProfile();
    renderUser();
    initializeAdminAccess();
    bindEvents();
    initializeRouteUi();
    

    await Promise.all([
    loadProducts(),
    loadShops(),
    loadPriorityProducts()
]);
    restoreSelectedShop();
    if(getSelectedShop()) recalculateCartPrices();
    recalculateCartPrices();

    renderCategories();
    renderProducts();
    renderPriorityProductsButton();

    // Остатки загружаются в фоне.
    // Когда придут — перерисуем товары.
    loadCurrentStocks()
        .then(() => {
            renderProducts();
        })
        .catch(error => {
            console.error(
                "Ошибка загрузки остатков:",
                error
            );
        });

    const largeTextEnabled = false;

    if (largeTextEnabled) {
        document.body.classList.add(
            "large-text-mode"
        );

        if (elements.largeTextToggle) {
            elements.largeTextToggle.textContent =
                "🔎 Обычный текст";
        }
    }

    renderCart();
}

function renderPriorityProductsButton() {
    const section =
        document.getElementById(
            "priorityProductsSection"
        );

    const countElement =
        document.getElementById(
            "priorityProductsCount"
        );

    if (!section || !countElement) {
        console.warn(
            "🔥 Не найдены элементы кнопки PriorityProducts"
        );

        return;
    }

    const activeItems =
        priorityProducts.filter(
            item => item.isActive !== false
        );

    console.log(
        "🔥 renderPriorityProductsButton:",
        activeItems.length
    );

    if (activeItems.length === 0) {
        section.hidden = true;
        return;
    }

    section.hidden = false;

    countElement.textContent =
        String(activeItems.length);
}

function openPriorityDrawer() {
    const drawer =
        document.getElementById(
            "priorityDrawer"
        );

    console.log(
        "🔥 openPriorityDrawer:",
        drawer
    );

    if (!drawer) {
        console.error(
            "🔥 priorityDrawer не найден"
        );

        return;
    }

    renderPriorityProducts();

    drawer.classList.add(
        "open"
    );

    document.body.classList.add(
        "priority-drawer-open"
    );
}


function closePriorityDrawer() {
    const drawer =
        document.getElementById(
            "priorityDrawer"
        );

    if (!drawer) {
        return;
    }

    drawer.classList.remove(
        "open"
    );

    document.body.classList.remove(
        "priority-drawer-open"
    );
}

function closePriorityDrawer() {
    if (!elements.priorityDrawer) {
        return;
    }

    elements.priorityDrawer.classList.remove(
        "open"
    );

    document.body.classList.remove(
        "priority-drawer-open"
    );
}

function getPriorityProduct(article) {
    return priorityProducts.find(
        item =>
            String(item.article).trim() ===
            String(article || "").trim()
    ) || null;
}


function isPriorityProduct(article) {
    return getPriorityProduct(article) !== null;
}

function openCartDrawer() {
    if (!elements.cartDrawer) {
        return;
    }

    renderDrawerCart();
    window.viarExpiryRefreshCart?.();

    elements.cartDrawer.classList.add("show");
    document.body.style.overflow = "hidden";
}

function closeCartDrawer() {
    if (!elements.cartDrawer) {
        return;
    }

    elements.cartDrawer.classList.remove("show");
    document.body.style.overflow = "";
}

function getDrawerCart() {
    return state.drawerMode === "return"
        ? state.returnCart
        : state.orderCart;
}

async function loadProducts() {
    try {
        elements.productsList.innerHTML = `
            <div class="no-products">
                Загрузка товаров...
            </div>
        `;

        const response = await fetch(
            `./products.json?v=${Date.now()}`,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Ошибка загрузки: ${response.status}`
            );
        }

        const loadedProducts =
            await response.json();

        if (!Array.isArray(loadedProducts)) {
            throw new Error(
                "products.json должен содержать массив"
            );
        }

        products = loadedProducts.map(product => ({
            ...product,

            name:
                product.nameUa ||
                product.name ||
                product.nameRu ||
                "Без названия",

            orderName:
                product.orderName ||
                product.nameUa ||
                product.name ||
                product.nameRu ||
                "Без названия",

            saleMode:
                (product.saleMode || "кг")
                    .toLowerCase()
                    .trim(),

            stock:
                Number(product.stock || 0),

            price:
                Number(product.price || 0),

            smallWholesalePrice:
                Number(product.smallWholesalePrice || 0),

            approximateWeightPerPiece:
                Number(
                    product.approximateWeightPerPiece || 0
                ),

            searchAliases:
                product.searchAliases || ""
        }));

        // DEV owner: same pricing source as the loyalty server.
        if (telegram?.initData) {
            try {
                const r = await fetch(API_BASE_URL+'/api/crm/loyalty/catalog-prices', {headers:{'X-Telegram-Init-Data':telegram.initData},cache:'no-store',signal:AbortSignal.timeout(7000)});
                if (!r.ok) throw Error('HTTP '+r.status);
                const prices = new Map((await r.json()).map(p=>[String(p.article),p]));
                products.forEach(p=>{const q=prices.get(String(p.article));if(q) for(const k of ['price','wholesalePrice','smallWholesalePrice','approximateWeightPerPiece']) p[k]=Number(q[k]||0);});
            } catch(e) { console.warn('DEV pricing sync failed',e); }
        }
        console.log(
            `Загружено товаров: ${products.length}`
        );

        console.log(
            "Первый товар:",
            products[0]
        );

    } catch (error) {
        console.error(
            "Ошибка загрузки товаров:",
            error
        );

        products = [];

        elements.productsList.innerHTML = `
            <div class="no-products">
                Не удалось загрузить товары
            </div>
        `;
    }
}

function getSelectedShop() {
    const selectedShopIdElement =
        document.getElementById(
            "selectedShopId"
        );

    const savedShopId =
        localStorage.getItem(
            "viar-selected-shop-id"
        );

    const selectedShopId =
        Number(
            selectedShopIdElement?.value ||
            savedShopId ||
            0
        );

    if (!selectedShopId) {
        return null;
    }

    return (
        shops.find(
            shop =>
                Number(shop.id) ===
                selectedShopId
        ) || null
    );
}

function getProductPrice(product) {
    if (!product) return 0;
    const retailPrice = Number(product.price) || 0;
    const wholesalePrice = Number(product.wholesalePrice) || 0;
    const smallWholesalePrice = Number(product.smallWholesalePrice) || 0;
    const priceType = String(getSelectedShop()?.priceType || "Розница")
        .trim().toLowerCase().replace(/\s+/g, " ");
    // Never sell at zero if a tier has not yet been populated in Excel.
    if (priceType === "опт" && wholesalePrice > 0) return wholesalePrice;
    if (["мелкий опт", "мелкоопт", "дрібний опт", "дрібний гурт"].includes(priceType)
        && smallWholesalePrice > 0) return smallWholesalePrice;
    return retailPrice;
}

function recalculateCartPrices() {
    const activeCart = [...state.orderCart, ...state.returnCart];

    activeCart.forEach(item => {
        const product =
            products.find(
                product =>
                    String(product.article) ===
                    String(item.article)
            );

        if (!product) {
            return;
        }

        item.price =
            getProductPrice(product);
        item.approximateWeightPerPiece = Number(product.approximateWeightPerPiece || 0);
    });

    saveCart();
    renderCart();
}

function initializeTelegram() {
    if (!telegram) {
        console.log("Приложение открыто вне Telegram");
        return;
    }

    telegram.ready();
    telegram.expand();

    const telegramVersion =
        Number.parseFloat(telegram.version || "0");

    if (
        telegramVersion >= 7.7 &&
        typeof telegram.disableVerticalSwipes === "function"
    ) {
        telegram.disableVerticalSwipes();
    }

    if (telegram.MainButton) {
        telegram.MainButton.hide();
        telegram.MainButton.offClick(sendOrder);
    }
}

function configureTelegramMainButton() {
    if (!telegram?.MainButton) {
        return;
    }

    telegram.MainButton.hide();
}
function renderUser() {
    const telegramUser = telegram?.initDataUnsafe?.user;

    if (!telegramUser) {
        elements.userName.textContent = "Тестовый пользователь";
        return;
    }

    const fullName = [
        telegramUser.first_name,
        telegramUser.last_name
    ]
        .filter(Boolean)
        .join(" ");

    elements.userName.textContent =
        fullName || telegramUser.username || `ID: ${telegramUser.id}`;
}

function initializeAdminAccess() {
    const tg = window.Telegram?.WebApp;

    const adminButton =
        document.getElementById("adminButton");

    if (!adminButton) {
        return;
    }

    const telegramUser =
        tg?.initDataUnsafe?.user;

    if (!telegramUser) {
        adminButton.hidden = true;
        return;
    }

    const telegramId =
        Number(telegramUser.id);

    const isAdmin =
        ADMIN_TELEGRAM_IDS.includes(
            telegramId
        );

    adminButton.hidden = true; // CRM admin page is accessed through navigation only.
}

async function loadShops() {
    try {
        const initData = window.Telegram?.WebApp?.initData || "";
        if (!initData) throw new Error("Потрібна авторизація Telegram");
        const response = await fetch(`${API_BASE_URL}/api/crm/shops/catalog`, {
            cache: "no-store", headers: { "X-Telegram-Init-Data": initData }
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const catalog = await response.json();
        if (!Array.isArray(catalog)) throw new Error("Некоректний довідник точок");
        shops = catalog;

        console.log(
            `Загружено точек: ${shops.length}`
        );
    } catch (error) {
        console.error(
            "Ошибка загрузки торговых точек:",
            error
        );

        shops = [];

        showToast(
            "Не удалось загрузить торговые точки",
            "error"
        );
    }
}

function normalizeShopSearch(value) {
    return String(value || "")
        .toLowerCase()
        .trim()
        .replaceAll("ё", "е");
}

function getShopSearchText(shop) {
    return normalizeShopSearch([
        shop.id,
        shop.name,
        shop.nameUa,
        shop.nameRu,
        shop.address,
        shop.district,
        shop.searchAliases
    ]
        .filter(Boolean)
        .join(" "));
}

function getShopDisplayName(shop) {
    return (
        shop.nameUa ||
        shop.nameRu ||
        shop.name ||
        "Без названия"
    );
}

function getFilteredShops() {
    const query = normalizeShopSearch(
        elements.shopSearch?.value || ""
    );

    if (!query) {
        return [];
    }

    return shops
        .filter((shop) => {
            const searchableText =
                getShopSearchText(shop);

            return searchableText.includes(query);
        })
        .slice(0, 20);
}

function renderShopSearchResults() {
    if (!elements.shopSearchResults) {
        return;
    }

    const searchText =
        elements.shopSearch.value.trim();

    elements.shopSearchResults.innerHTML = "";

    if (searchText.length === 0) {
        elements.shopSearchResults.classList.remove(
            "show"
        );

        return;
    }

    const filteredShops =
        getFilteredShops();

    if (filteredShops.length === 0) {
        elements.shopSearchResults.innerHTML = `
            <div class="shop-no-results">
                Торговые точки не найдены
            </div>
        `;

        elements.shopSearchResults.classList.add(
            "show"
        );

        return;
    }

    filteredShops.forEach((shop) => {
        const button =
            document.createElement("button");

        button.type = "button";
        button.className = "shop-result-item";

        button.innerHTML = `
            <strong>
                ${escapeHtml(getShopDisplayName(shop))}
            </strong>

            <span>
                ${escapeHtml(shop.address || "")}
            </span>
        `;

button.addEventListener("click", () => {
    selectShop(shop);
});

        elements.shopSearchResults.appendChild(
            button
        );
    });

    elements.shopSearchResults.classList.add(
        "show"
    );
}

function selectShop(shop) {
    const selectedShopId =
        document.getElementById("selectedShopId");

    const selectedShopName =
        document.getElementById("selectedShopName");

    const selectedShopAddress =
        document.getElementById("selectedShopAddress");

    const selectedShopCard =
        document.getElementById("selectedShopCard");

    const historyButton =
        document.getElementById("historyButton");

    const historyContainer =
        document.getElementById("historyContainer");

    const shopSearch =
        document.getElementById("shopSearch");

    const shopSearchResults =
        document.getElementById("shopSearchResults");

    // Записываем выбранную точку
    if (selectedShopId) {
        selectedShopId.value =
            String(shop.id);
    }

    if (selectedShopName) {
        selectedShopName.textContent =
            getShopDisplayName(shop);
    }

    if (selectedShopAddress) {
        selectedShopAddress.textContent =
            shop.address ||
            "Адрес не указан";
    }

    // Показываем выбранную точку
    if (selectedShopCard) {
        selectedShopCard.hidden = false;
    }

    // Показываем историю
    if (historyButton) {
        historyButton.hidden = false;
    }

    if (historyContainer) {
        historyContainer.hidden = true;
        historyContainer.innerHTML = "";
    }

    // Очищаем поиск
    if (shopSearch) {
        shopSearch.value = "";
        shopSearch.style.display = "none";
    }

    if (shopSearchResults) {
        shopSearchResults.innerHTML = "";

        shopSearchResults.classList.remove(
            "show"
        );
    }

    // Запоминаем точку
    localStorage.setItem(
        "viar-selected-shop-id",
        String(shop.id)
    );

 // Пересчитываем корзину
recalculateCartPrices();

// Обновляем цены в каталоге
renderProducts();

    document.getElementById("openShopCardButton")?.removeAttribute("hidden");
    window.viarExpiryShopChanged?.(shop);
    triggerHaptic("success");
}

function clearSelectedShop() {
    const selectedShopId =
        document.getElementById("selectedShopId");

    const selectedShopName =
        document.getElementById("selectedShopName");

    const selectedShopAddress =
        document.getElementById("selectedShopAddress");

    const selectedShopCard =
        document.getElementById("selectedShopCard");

    const historyButton =
        document.getElementById("historyButton");

    const historyContainer =
        document.getElementById("historyContainer");

    const shopSearch =
        document.getElementById("shopSearch");

    const shopSearchResults =
        document.getElementById("shopSearchResults");

    document.getElementById("openShopCardButton")?.setAttribute("hidden", "");
    // Убираем выбранную точку
    if (selectedShopId) {
        selectedShopId.value = "";
    }

    if (selectedShopName) {
        selectedShopName.textContent = "";
    }

    if (selectedShopAddress) {
        selectedShopAddress.textContent = "";
    }

    if (selectedShopCard) {
        selectedShopCard.hidden = true;
    }

    // Историю выбранной точки тоже скрываем
    if (historyButton) {
        historyButton.hidden = true;
    }

    if (historyContainer) {
        historyContainer.hidden = true;
        historyContainer.innerHTML = "";
    }

    // Возвращаем поиск
    if (shopSearch) {
        shopSearch.value = "";
        shopSearch.style.display = "";
        shopSearch.focus();
    }

    if (shopSearchResults) {
        shopSearchResults.innerHTML = "";
        shopSearchResults.classList.remove("show");
    }

    // Удаляем сохранённую точку
    localStorage.removeItem(
        "viar-selected-shop-id"
    );
    window.viarExpiryShopChanged?.(null);

    queueLoyaltyPreview();
    triggerHaptic("success");
}

function restoreSelectedShop() {
    const savedShopId = Number(
        localStorage.getItem(
            "viar-selected-shop-id"
        )
    );

    if (!savedShopId) {
        return;
    }

    const savedShop = shops.find(
        (shop) => shop.id === savedShopId
    );

    if (savedShop) {
        selectShop(savedShop);
    }
}

function renderCategories() {
const productCategories = products
    .map((product) =>
        String(product.category || "").trim()
    )
    .filter(Boolean);

const uniqueCategories = [
    "Все",
    ...new Set(productCategories)
];

    elements.categories.innerHTML = "";

    /*
     * Если выбранной категории больше нет,
     * автоматически возвращаемся на "Все".
     */
    if (
        !uniqueCategories.includes(
            state.selectedCategory
        )
    ) {
        state.selectedCategory = "Все";
    }

    uniqueCategories.forEach((category) => {
        const button =
            document.createElement("button");

        button.type = "button";
        button.className = "category-button";
        button.textContent = category;
        button.dataset.category = category;

        if (
            category ===
            state.selectedCategory
        ) {
            button.classList.add("active");
        }

        button.addEventListener(
            "click",
            () => {
                state.selectedCategory =
                    state.selectedCategory === category ? "Все" : category;

                if (elements.productSearch) {
                    elements.productSearch.blur();
                }

                renderCategories();
                renderProducts();
            }
        );

        elements.categories.appendChild(
            button
        );
    });
}

function hideProductKeyboardKeepResults() {
    if (!elements.productSearch) {
        return;
    }

    if (
        document.activeElement !==
        elements.productSearch
    ) {
        return;
    }

    elements.productSearch.blur();

    // Очищаем только видимое поле.
    // state.productSearchQuery не трогаем.
    elements.productSearch.value = "";
}

function getFilteredProducts() {
    const searchText = normalizeText(
        state.productSearchQuery || ""
    );

    return products.filter((product) => {
        const category = String(
            product.category || ""
        ).trim();

        const normalizedCategory = normalizeText(category);

const normalizedSelectedCategory = normalizeText(
    state.selectedCategory || "Все"
);

const matchesCategory =
    normalizedSelectedCategory === normalizeText("Все") ||
    normalizedCategory === normalizedSelectedCategory;

        const searchableText = normalizeText(
            [
                product.name,
                product.nameUa,
                product.nameRu,
                product.orderName,
                product.searchAliases,
                product.article,
                product.category
            ]
                .filter(Boolean)
                .join(" ")
        );

        const matchesSearch =
            searchText.length === 0 ||
            searchableText.includes(searchText);

        return matchesCategory && matchesSearch;
    });
}

function renderProducts() {
    const filteredProducts = getFilteredProducts();

    elements.productsList.innerHTML = "";
    elements.productsCount.textContent =
        `${filteredProducts.length} позиций`;

    if (filteredProducts.length === 0) {
        elements.productsList.innerHTML = `
            <div class="no-products">
                Товары не найдены
            </div>
        `;

        return;
    }

    filteredProducts.forEach((product) => {
        const productElement = createProductElement(product);
        elements.productsList.appendChild(productElement);
    });
}

function createProductElement(product) {
    const card = document.createElement("article");
    card.className = "product-card";
    card.id = `product-${product.id}`;

    const isAvailable =
    product.isAvailable &&
    canAddProductByStock(product);

    const stock =
    Number(product.stock || 0);

const stockUnit =
    product.unit1C ||
    product.unit ||
    "кг";

let availabilityText = "";

if (!product.isAvailable) {
    availabilityText =
        "● Немає в наявності";
}
else if (!canAddProductByStock(product)) {
    availabilityText =
        `● Недостатній залишок · ${formatStock(stock)} ${stockUnit}`;
}
else {
    availabilityText =
        `● В наявності · Залишок: ${formatStock(stock)} ${stockUnit}`;
}

    const canAddProduct =
    state.activeMode === "return" ||
    isAvailable;

    const saleMode =
    (product.saleMode || "кг")
        .toLowerCase()
        .trim();

let selectedUnit =
    saleMode === "шт"
        ? "шт"
        : "кг";

const canUseKg =
    saleMode === "кг" ||
    saleMode === "кг/шт";

const canUsePiece =
    saleMode === "шт" ||
    saleMode === "кг/шт";

const showUnitSwitch =
    saleMode === "кг/шт";

let unitSwitchHtml = "";

if (showUnitSwitch) {
    unitSwitchHtml = `
        <div class="product-unit-section">
            <div class="unit-section-title">
                Оберіть одиницю
            </div>

            <div class="unit-switch">
                <button
                    type="button"
                    class="unit-switch-button ${
                        selectedUnit === "кг"
                            ? "active"
                            : ""
                    }"
                    data-unit="кг"
                >
                    <span class="unit-icon">⚖️</span>
                    <span class="unit-name">КГ</span>
                    <span class="unit-check">✓</span>
                </button>

                <button
                    type="button"
                    class="unit-switch-button ${
                        selectedUnit === "шт"
                            ? "active"
                            : ""
                    }"
                    data-unit="шт"
                >
                    <span class="unit-icon">📦</span>
                    <span class="unit-name">ШТ</span>
                    <span class="unit-check">✓</span>
                </button>
            </div>
        </div>
    `;
}

card.innerHTML = `
    <div class="viar-watermark" aria-hidden="true">
        <div class="viar-watermark-logo">
            ВІАР
        </div>

        <div class="viar-watermark-slogan">
            ЯКІСТЬ • СМАК • ДОВІРА
        </div>
    </div>

    <div class="product-card-header">
        <h3 class="product-name">
            ${escapeHtml(product.name)}
        </h3>

        <button
            type="button"
            class="info-button"
            aria-label="Інформація про товар"
        >
            i
        </button>
    </div>

   <div class="product-price-label">
    ${
        selectedUnit === "шт"
            ? "Ціна за шт"
            : "Ціна за кг"
    }
</div>

<div class="product-price-value">
    ${formatMoney(getProductPrice(product))}
    <span>
        ${
            selectedUnit === "шт"
                ? "грн/шт"
                : "грн/кг"
        }
    </span>
</div>

<div class="availability ${
    isAvailable
        ? "available"
        : "unavailable"
}">
    ${availabilityText}
</div>
    <div class="product-divider"></div>

    ${unitSwitchHtml}

    <div class="product-bottom">
        <div class="product-controls">
            <div class="quantity-control">
                <button
                    type="button"
                    class="quantity-button minus-button"
                    ${canAddProduct ? "" : "disabled"}
                    aria-label="Зменшити кількість"
                >
                    −
                </button>

                <input
                    type="number"
                    class="quantity-input"
                value="${
    selectedUnit === "шт"
        ? "1"
        : state.activeMode === "return"
            ? "0.001"
            : "0.1"
}"
min="${
    selectedUnit === "шт"
        ? "1"
        : state.activeMode === "return"
            ? "0.001"
            : "0.1"
}"
step="${
    selectedUnit === "шт"
        ? "1"
        : state.activeMode === "return"
            ? "0.001"
            : "0.1"
}"
                    inputmode="decimal"
                    ${canAddProduct ? "" : "disabled"}
                >

                <button
                    type="button"
                    class="quantity-button plus-button"
                    ${canAddProduct ? "" : "disabled"}
                    aria-label="Збільшити кількість"
                >
                    +
                </button>
            </div>

            <div class="product-estimated-total">
                <span class="estimated-symbol">≈</span>
                <span class="estimated-value">0</span>
                <span class="estimated-currency">грн</span>
            </div>
        </div>

        <button
            type="button"
            class="add-button"
            ${canAddProduct ? "" : "disabled"}
        >
             <span class="add-button-icon">🛒</span>

            <span class="add-button-text">
                ${
                    canAddProduct
                        ? state.activeMode === "return"
                            ? "Додати в повернення"
                            : "Додати в замовлення"
                        : "Немає в наявності"
                }
            </span>
        </button>
    </div>
`;

    const infoButton =
    card.querySelector(".info-button");

if (infoButton) {
    infoButton.addEventListener("click", () => {
        openProductModal(product);
    });
}

  if (!canAddProduct) {
    card.classList.add("product-unavailable");
    return card;
}

    const quantityInput =
        card.querySelector(".quantity-input");

    const minusButton =
        card.querySelector(".minus-button");

    const plusButton =
        card.querySelector(".plus-button");

    const addButton =
        card.querySelector(".add-button");

    const estimatedTotalElement =
        card.querySelector(
            ".product-estimated-total"
        );

    const unitButtons =
        card.querySelectorAll(
            ".unit-switch-button"
        );

    const priceLabelElement =
    card.querySelector(
        ".product-price-label"
    );

const priceValueElement =
    card.querySelector(
        ".product-price-value"
    );

function updatePriceDisplay() {
    const saleMode =
        (product.saleMode || "кг")
            .toLowerCase()
            .trim();

    if (!priceLabelElement ||
        !priceValueElement) {
        return;
    }

    if (saleMode === "шт") {
        priceLabelElement.textContent =
            "Ціна за шт";

        priceValueElement.innerHTML = `
            ${formatMoney(getProductPrice(product))}
            <span>грн/шт</span>
        `;

        return;
    }

    if (selectedUnit === "шт") {
const piecePrice =
    getProductPrice(product) *
            Number(
                product.approximateWeightPerPiece || 0
            );

        priceLabelElement.textContent =
            "Ціна за шт приблизно";

        priceValueElement.innerHTML = `
            ≈ ${formatMoney(piecePrice)}
            <span>грн/шт</span>
        `;
    } else {
        priceLabelElement.textContent =
            "Ціна за кг";

        priceValueElement.innerHTML = `
            ${formatMoney(getProductPrice(product))}
            <span>грн/кг</span>
        `;
    }
}    

    
    function getStep() {
    if (selectedUnit === "шт") {
        return 1;
    }

    return state.activeMode === "return"
        ? 0.001
        : 0.1;
}

    
    function updateQuantitySettings() {
    const step = getStep();

    quantityInput.step = String(step);
    quantityInput.min = String(step);

    if (selectedUnit === "шт") {
        quantityInput.value = "1";
        quantityInput.inputMode = "numeric";
    } else if (state.activeMode === "return") {
        quantityInput.value = "0.001";
        quantityInput.inputMode = "decimal";
    } else {
        quantityInput.value = "0.1";
        quantityInput.inputMode = "decimal";
    }

    updateEstimatedTotal();
}

    function calculateEstimatedTotal() {
    const quantity =
        parseQuantity(quantityInput.value);

    const price =
    getProductPrice(product);

    const saleMode =
        (product.saleMode || "кг")
            .toLowerCase()
            .trim();

    // Товар продаётся ТОЛЬКО поштучно:
    // цена в Excel считается ценой за 1 шт.
    if (saleMode === "шт") {
        return roundMoney(
            quantity * price
        );
    }

    // Товар кг/шт, но сейчас выбраны штуки:
    // цена в Excel за кг,
    // поэтому переводим штуки в примерный вес.
    if (selectedUnit === "шт") {
        const weightPerPiece =
            Number(
                product.approximateWeightPerPiece || 0
            );

        const estimatedWeight =
            quantity * weightPerPiece;

        return roundMoney(
            estimatedWeight * price
        );
    }

    // Обычный товар в кг
    return roundMoney(
        quantity * price
    );
}



    function updateEstimatedTotal() {
    const total =
        calculateEstimatedTotal();

    const valueElement =
        estimatedTotalElement.querySelector(
            ".estimated-value"
        );

    if (valueElement) {
        valueElement.textContent =
            formatMoney(total);
    }
}

    unitButtons.forEach((button) => {
    button.addEventListener("click", () => {
        unitButtons.forEach((item) =>
            item.classList.remove("active")
        );

        button.classList.add("active");

        selectedUnit =
            button.dataset.unit;

        updateQuantitySettings();
        updatePriceDisplay();
    });
});

    minusButton.addEventListener("click", () => {
        const step = getStep();

        const currentValue =
            parseQuantity(quantityInput.value);

        const newValue =
            Math.max(step, currentValue - step);

        quantityInput.value =
            formatInputQuantity(
                newValue,
                step
            );

        updateEstimatedTotal();
    });

    plusButton.addEventListener("click", () => {
        const step = getStep();

        const currentValue =
            parseQuantity(quantityInput.value);

        const newValue =
            currentValue + step;

        quantityInput.value =
            formatInputQuantity(
                newValue,
                step
            );

        updateEstimatedTotal();
    });

    quantityInput.addEventListener(
        "input",
        updateEstimatedTotal
    );

    quantityInput.addEventListener("change", () => {
        const step = getStep();

        let quantity =
            parseQuantity(quantityInput.value);

        if (quantity < step) {
            quantity = step;
        }

        quantityInput.value =
            formatInputQuantity(
                quantity,
                step
            );

        updateEstimatedTotal();
    });

    addButton.addEventListener("click", () => {
        const quantity =
            parseQuantity(quantityInput.value);

        addToCart(
            product,
            quantity,
            selectedUnit
        );
    });

    updatePriceDisplay();
updateEstimatedTotal();

return card;
}


function addToCart(
    product,
    quantity,
    selectedUnit
) {
    if (
        !Number.isFinite(quantity) ||
        quantity <= 0
    ) {
        showToast(
            "Введите правильное количество",
            "error"
        );

        return;
    }

    const activeCart = getActiveCart();

    const cartKey =
        `${product.id}-${selectedUnit}`;

    const existingItem = activeCart.find(
        (item) => item.cartKey === cartKey
    );

    if (existingItem) {
        existingItem.quantity =
            roundQuantity(
                existingItem.quantity +
                quantity
            );

        existingItem.price =
    getProductPrice(product);

        existingItem.approximateWeightPerPiece =
            Number(
                product.approximateWeightPerPiece || 0
            );
    } else {
        activeCart.push({
            cartKey: cartKey,
            productId: product.id,
            article: product.article,
            name: product.name,
            unit: selectedUnit,
            quantity: roundQuantity(quantity),
            price: getProductPrice(product),
            approximateWeightPerPiece:
                Number(
                    product.approximateWeightPerPiece || 0
                )
        });
    }

    saveCart();
    renderCart();
    renderProducts();
    updateSummary();
    renderDrawerCart();

    triggerHaptic("success");

    const operationText =
        state.activeMode === "return"
            ? "в возврат"
            : "в заказ";

    showToast(
        `${product.name} добавлено ${operationText}`,
        "success"
    );
}

function calculateItemEstimatedWeight(item) {
    if (item.unit === "шт") {
        return roundQuantity(
            item.quantity *
            Number(
                item.approximateWeightPerPiece || 0
            )
        );
    }

    return roundQuantity(item.quantity);
}

function calculateItemEstimatedTotal(item) {
    const estimatedWeight =
        calculateItemEstimatedWeight(item);

    return roundMoney(
        estimatedWeight *
        Number(item.price || 0)
    );
}

function calculateCartTotal() {
    return state.orderCart.reduce(
        (total, item) => {
            return (
                total +
                calculateItemEstimatedTotal(item)
            );
        },
        0
    );
}


function roundMoney(value) {
    return Math.round(
        (Number(value) +
            Number.EPSILON) * 100
    ) / 100;
}

function formatMoney(value) {
    return new Intl.NumberFormat("ru-RU", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(Number(value || 0));
}

function makeReturnReasonField(item) {
    const label = document.createElement("label");
    label.className = "return-reason-field";
    const title = document.createElement("span");
    title.textContent = "Причина повернення";
    const select = document.createElement("select");
    select.className = "return-reason-select";
    select.dataset.cartKey = item.cartKey;
    select.add(new Option("Оберіть причину", ""));
    for (const [code, name] of RETURN_REASON_OPTIONS) select.add(new Option(name, code));
    select.value = validReturnReason(item.returnReason) ? item.returnReason : "";
    select.classList.toggle("return-reason-missing", !select.value);
    select.addEventListener("change", () => {
        item.returnReason = select.value;
        saveCart();
        // Both legacy and drawer carts render the same objects.
        document.querySelectorAll(".return-reason-select").forEach(other => {
            if (other.dataset.cartKey === String(item.cartKey)) {
                other.value = select.value;
                other.classList.toggle("return-reason-missing", !select.value);
            }
        });
    });
    label.append(title, select);
    return label;
}

function renderCart() {
    const activeCart = getActiveCart();

    elements.cartList.innerHTML = "";

    elements.cartTitle.textContent =
        state.activeMode === "return"
            ? "Корзина возврата"
            : "Корзина заказа";

    const cartIsEmpty =
        activeCart.length === 0;

    elements.emptyCart.style.display =
        cartIsEmpty ? "block" : "none";

    elements.emptyCart.textContent =
        state.activeMode === "return"
            ? "Возврат пока пустой"
            : "Заказ пока пустой";

    elements.clearCartButton.style.display =
        cartIsEmpty
            ? "none"
            : "inline-block";

    activeCart.forEach((item) => {
        const cartItem =
            document.createElement("div");

        cartItem.className = "cart-item";

        const estimatedWeight =
            calculateItemEstimatedWeight(item);

        const estimatedTotal =
            calculateItemEstimatedTotal(item);

        const priceHtml =
            state.activeMode === "order"
                ? `
                    <div class="cart-item-price">
                        ≈ ${formatMoney(
                            estimatedTotal
                        )} грн
                    </div>
                `
                : "";

        cartItem.innerHTML = `
            <div class="cart-item-info">
                <div class="cart-item-name">
                    ${escapeHtml(item.name)}
                </div>

                <div class="cart-item-quantity">
                    ${formatQuantity(item.quantity)}
                    ${escapeHtml(item.unit)}

                    ${
                        item.unit === "шт"
                            ? `
                                <br>
                                ≈ ${formatQuantity(
                                    estimatedWeight
                                )} кг
                            `
                            : ""
                    }
                </div>

                ${priceHtml}
            </div>

            <button
                type="button"
                class="remove-cart-button"
                aria-label="Удалить товар"
            >
                ✕
            </button>
        `;

        const removeButton =
            cartItem.querySelector(
                ".remove-cart-button"
            );

        removeButton.addEventListener(
            "click",
            () => {
                removeFromCart(
                    item.cartKey
                );
            }
        );

        if (state.activeMode === "return") {
            cartItem.querySelector(".cart-item-info").append(makeReturnReasonField(item));
        }
        elements.cartList.appendChild(
            cartItem
        );
    });

    updateSummary();
}

   function removeFromCart(cartKey) {
    if (state.activeMode === "return") {
        state.returnCart =
            state.returnCart.filter(
                (item) =>
                    item.cartKey !== cartKey
            );
    } else {
        state.orderCart =
            state.orderCart.filter(
                (item) =>
                    item.cartKey !== cartKey
            );
    }

    saveCart();
    renderCart();
    renderProducts();
    renderDrawerCart();

    triggerHaptic("warning");
}

function updateSummary() {
    const activeCart = getActiveCart();

    const activePositions = activeCart.length;

    const activeQuantity = activeCart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    const totalItemsCount =
        state.orderCart.length +
        state.returnCart.length;

    const activeTotal = activeCart.reduce(
        (sum, item) => {
            return sum + calculateItemEstimatedTotal(item);
        },
        0
    );

    if (elements.cartBadge) {
        elements.cartBadge.textContent =
            totalItemsCount;
    }

    if (elements.floatingCartCount) {
        elements.floatingCartCount.textContent =
            totalItemsCount;
    }

    if (elements.totalPositions) {
        elements.totalPositions.textContent =
            activePositions;
    }

    if (elements.totalQuantity) {
        elements.totalQuantity.textContent =
            formatQuantity(activeQuantity);
    }

    if (elements.totalPrice) {
        const totalTitle =
            state.activeMode === "return"
                ? "Сумма возврата"
                : "Примерная сумма заказа";

        elements.totalPrice.innerHTML = `
            <span>${totalTitle}</span>
            <strong>
                ≈ ${formatMoney(activeTotal)} грн
            </strong>
        `;
    }

    const nothingToSend =
        state.orderCart.length === 0 &&
        state.returnCart.length === 0;

    if (elements.sendOrderButton) {
        elements.sendOrderButton.disabled =
            viarOrderSending || nothingToSend;
    }

    if (elements.floatingCartButton) {
        elements.floatingCartButton.classList.toggle(
            "has-items",
            totalItemsCount > 0
        );
    }

    if (telegram?.MainButton) {
        telegram.MainButton.hide();
    }
}

function clearCart() {
    const activeCart = getActiveCart();

    if (activeCart.length === 0) {
        return;
    }

    const operationTitle =
        state.activeMode === "return"
            ? "возврат"
            : "заказ";

    const confirmed = confirm(
        `Очистить весь ${operationTitle}?`
    );

    if (!confirmed) {
        return;
    }

    if (state.activeMode === "return") {
        state.returnCart = [];
    } else {
        state.orderCart = [];
    }

    if(!state.orderCart.length&&!state.returnCart.length){
        const comment=document.getElementById("drawerOrderComment");
        if(comment)comment.value="";
        try{localStorage.removeItem("viar-order-comment-v1833-"+(telegram?.initDataUnsafe?.user?.id??"unknown"));}catch{}
    }
    saveCart();
    renderCart();
    renderProducts();
    renderDrawerCart();

    showToast(
        state.activeMode === "return"
            ? "Возврат очищен"
            : "Заказ очищен"
    );
}

function renderDrawerCart() {
    queueLoyaltyPreview();
    if (!elements.drawerCartList) {
        return;
    }

    const activeCart = getDrawerCart();

    elements.drawerCartList.innerHTML = "";

    const isEmpty = activeCart.length === 0;

    if (elements.drawerEmptyCart) {
        elements.drawerEmptyCart.style.display =
            isEmpty ? "block" : "none";

        elements.drawerEmptyCart.textContent =
            state.drawerMode === "return"
                ? "Корзина возврата пока пустая"
                : "Корзина заказа пока пустая";
    }

    const refreshCart = () => {
        saveCart();
        renderDrawerCart();

        if (typeof renderCart === "function") {
            renderCart();
        }

        if (typeof renderProducts === "function") {
            renderProducts();
        }

        if (typeof updateSummary === "function") {
            updateSummary();
        }
    };

    const productsList =
        Array.isArray(state.products)
            ? state.products
            : (
                typeof products !== "undefined" &&
                Array.isArray(products)
                    ? products
                    : []
            );

    activeCart.forEach((item) => {
        const product = productsList.find(
            (productItem) =>
                Number(productItem.id) ===
                    Number(item.productId) ||
                (
                    item.article &&
                    String(productItem.article) ===
                        String(item.article)
                )
        );

        const saleMode = String(
            product?.saleMode ??
            product?.SaleMode ??
            item.saleMode ??
            "кг"
        )
            .toLowerCase()
            .trim();

        const approximateWeightPerPiece = Number(
            product?.approximateWeightPerPiece ??
            product?.ApproximateWeightPerPiece ??
            item.approximateWeightPerPiece ??
            0
        );

        const canUseKg =
            saleMode === "кг" ||
            saleMode === "кг/шт";

        const canUsePiece =
            saleMode === "шт" ||
            saleMode === "кг/шт";

        const canSwitchUnit =
            saleMode === "кг/шт" &&
            Number.isFinite(
                approximateWeightPerPiece
            ) &&
            approximateWeightPerPiece > 0;

        if (!item.unit) {
            item.unit =
                saleMode === "шт"
                    ? "шт"
                    : "кг";
        }

        if (
            item.unit === "шт" &&
            !canUsePiece
        ) {
            item.unit = "кг";
        }

        if (
            item.unit === "кг" &&
            !canUseKg
        ) {
            item.unit = "шт";
        }

        const row =
            document.createElement("div");

        row.className = "drawer-cart-item";

        const getStep = () => {
            if (item.unit === "шт") {
                return 1;
            }

            return state.drawerMode === "return"
                ? 0.001
                : 0.1;
        };

        const estimatedTotal =
            calculateItemEstimatedTotal(item);

        const unitHtml = canSwitchUnit
            ? `
                <select
                    class="drawer-unit-select"
                    aria-label="Единица измерения"
                >
                    <option
                        value="кг"
                        ${
                            item.unit === "кг"
                                ? "selected"
                                : ""
                        }
                    >
                        КГ
                    </option>

                    <option
                        value="шт"
                        ${
                            item.unit === "шт"
                                ? "selected"
                                : ""
                        }
                    >
                        ШТ
                    </option>
                </select>
            `
            : `
                <div class="drawer-item-unit">
                    ${escapeHtml(
                        String(
                            item.unit || ""
                        ).toUpperCase()
                    )}
                </div>
            `;

        const weightHintHtml =
            item.unit === "шт" &&
            approximateWeightPerPiece > 0
                ? `
                    <div class="drawer-item-weight-hint">
                        ≈ ${formatQuantity(
                            Number(
                                item.quantity || 0
                            ) *
                            approximateWeightPerPiece
                        )} кг
                    </div>
                `
                : "";

        row.innerHTML = `
            <div class="drawer-item-top">
                <div>
                    <div class="drawer-item-name">
                        ${escapeHtml(
                            item.name ||
                            product?.name ||
                            product?.Name ||
                            "Товар"
                        )}
                    </div>

                    ${unitHtml}

                    ${weightHintHtml}
                </div>

                <button
                    type="button"
                    class="drawer-remove-button"
                    aria-label="Удалить товар"
                >
                    ✕
                </button>
            </div>

            <div class="drawer-item-editor">
                <button
                    type="button"
                    class="
                        drawer-edit-button
                        drawer-minus-button
                    "
                    aria-label="Уменьшить количество"
                >
                    −
                </button>

                <input
                    type="text"
                    class="drawer-quantity-input"
                    value="${
                        formatQuantity(
                            item.quantity
                        )
                    }"
                    inputmode="${
                        item.unit === "шт"
                            ? "numeric"
                            : "decimal"
                    }"
                    autocomplete="off"
                >

                <button
                    type="button"
                    class="
                        drawer-edit-button
                        drawer-plus-button
                    "
                    aria-label="Увеличить количество"
                >
                    +
                </button>
            </div>

            <div class="drawer-item-price">
                ≈ ${formatMoney(
                    estimatedTotal
                )} грн
            </div>
        `;

        if (state.drawerMode === "return") {
            row.append(makeReturnReasonField(item));
        }

                const removeButton =
            row.querySelector(
                ".drawer-remove-button"
            );

        const minusButton =
            row.querySelector(
                ".drawer-minus-button"
            );

        const plusButton =
            row.querySelector(
                ".drawer-plus-button"
            );

        const quantityInput =
            row.querySelector(
                ".drawer-quantity-input"
            );

        const unitSelect =
            row.querySelector(
                ".drawer-unit-select"
            );

        removeButton?.addEventListener(
            "click",
            () => {
                removeFromDrawerCart(
                    item.cartKey
                );
            }
        );

        unitSelect?.addEventListener(
            "change",
            () => {
                const oldUnit = item.unit;
                const newUnit = unitSelect.value;

                if (oldUnit === newUnit) {
                    return;
                }

                if (
                    approximateWeightPerPiece <= 0
                ) {
                    return;
                }

                const currentQuantity =
                    Number(item.quantity) || 0;

                if (
                    oldUnit === "кг" &&
                    newUnit === "шт"
                ) {
                    item.quantity = Math.max(
                        1,
                        Math.round(
                            currentQuantity /
                            approximateWeightPerPiece
                        )
                    );
                }

                if (
                    oldUnit === "шт" &&
                    newUnit === "кг"
                ) {
                    item.quantity = Number(
                        (
                            currentQuantity *
                            approximateWeightPerPiece
                        ).toFixed(3)
                    );

                    item.quantity = Math.max(
                        state.drawerMode === "return"
                            ? 0.001
                            : 0.1,
                        item.quantity
                    );
                }

                item.unit = newUnit;

                refreshCart();

                if (
                    typeof triggerHaptic ===
                    "function"
                ) {
                    triggerHaptic("selection");
                }
            }
        );

        minusButton?.addEventListener(
            "click",
            () => {
                const step = getStep();

                let value =
                    Number(item.quantity) || step;

                value -= step;

                if (item.unit === "шт") {
                    value = Math.max(
                        1,
                        Math.round(value)
                    );
                } else {
                    value = Math.max(
                        step,
                        Number(value.toFixed(3))
                    );
                }

                item.quantity = value;

                refreshCart();
            }
        );

        plusButton?.addEventListener(
            "click",
            () => {
                const step = getStep();

                let value =
                    Number(item.quantity) || 0;

                value += step;

                if (item.unit === "шт") {
                    value = Math.round(value);
                } else {
                    value = Number(
                        value.toFixed(3)
                    );
                }

                item.quantity = value;

                refreshCart();
            }
        );

        quantityInput?.addEventListener(
            "change",
            () => {
                const step = getStep();

                let value =
                    parseQuantity(
                        quantityInput.value
                    );

                if (
                    !Number.isFinite(value)
                ) {
                    value = step;
                }

                if (item.unit === "шт") {
                    value = Math.max(
                        1,
                        Math.round(value)
                    );
                } else {
                    value = Math.max(
                        step,
                        Number(value.toFixed(3))
                    );
                }

                item.quantity = value;

                refreshCart();
            }
        );

        elements.drawerCartList.appendChild(
            row
        );
    });

    const active = getDrawerCart();

    const positions = active.length;

    const quantity = active.reduce(
        (sum, item) =>
            sum + Number(item.quantity || 0),
        0
    );

    const total = active.reduce(
        (sum, item) =>
            sum +
            calculateItemEstimatedTotal(item),
        0
    );

    if (elements.drawerOrderCount) {
        elements.drawerOrderCount.textContent =
            state.orderCart.length;
    }

    if (elements.drawerReturnCount) {
        elements.drawerReturnCount.textContent =
            state.returnCart.length;
    }

    if (elements.drawerCartSummary) {
        elements.drawerCartSummary.textContent =
            `Заказ: ${state.orderCart.length} · Возврат: ${state.returnCart.length}`;
    }

    if (elements.drawerPositions) {
        elements.drawerPositions.textContent =
            positions;
    }

    if (elements.drawerQuantity) {
        elements.drawerQuantity.textContent =
            formatQuantity(quantity);
    }

    if (elements.drawerTotalTitle) {
        elements.drawerTotalTitle.textContent =
            state.drawerMode === "return"
                ? "Примерная сумма возврата"
                : "Примерная сумма заказа";
    }

    if (elements.drawerTotalPrice) {
        elements.drawerTotalPrice.textContent =
            `≈ ${formatMoney(total)} грн`;
    }

    if (elements.drawerSendButton) {
        elements.drawerSendButton.disabled =
            viarOrderSending || (state.orderCart.length === 0 &&
            state.returnCart.length === 0);
        window.viarExpiryCartWarning?.();
    }
}

async function loadAdminFinance() {
    const container =
        document.getElementById(
            "adminFinanceContainer"
        );

    if (!container) {
        return;
    }

    container.hidden = false;

    container.innerHTML =
        "Завантаження...";

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/admin/finance`,
            {
                method: "GET",

                headers: {
                    "X-Telegram-Init-Data":
                        window.Telegram
                            ?.WebApp
                            ?.initData || ""
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status}`
            );
        }

        const finance =
            await response.json();

        container.innerHTML = `
            <div class="admin-finance-card">

                <h4>
                    ☀️ Сьогодні
                </h4>

                <div>
                    Продажі:
                    <strong>
                        ${formatMoney(finance.salesToday)}
                        грн
                    </strong>
                </div>

                <div>
                    Собівартість:
                    <strong>
                        ${formatMoney(finance.costToday)}
                        грн
                    </strong>
                </div>

                <div>
                    Прибуток:
                    <strong>
                        ${formatMoney(finance.profitToday)}
                        грн
                    </strong>
                </div>

                <div>
                    Маржа:
                    <strong>
                        ${Number(
                            finance.marginToday || 0
                        ).toFixed(1)}%
                    </strong>
                </div>

            </div>

            <div class="admin-finance-card">

                <h4>
                    📅 За місяць
                </h4>

                <div>
                    Продажі:
                    <strong>
                        ${formatMoney(finance.salesMonth)}
                        грн
                    </strong>
                </div>

                <div>
                    Собівартість:
                    <strong>
                        ${formatMoney(finance.costMonth)}
                        грн
                    </strong>
                </div>

                <div>
                    Прибуток:
                    <strong>
                        ${formatMoney(finance.profitMonth)}
                        грн
                    </strong>
                </div>

                <div>
                    Маржа:
                    <strong>
                        ${Number(
                            finance.marginMonth || 0
                        ).toFixed(1)}%
                    </strong>
                </div>

            </div>
        `;
    }
    catch (error) {
        console.error(
            "Ошибка финансов:",
            error
        );

        container.innerHTML =
            "Не вдалося завантажити фінанси.";
    }
}


function removeFromDrawerCart(cartKey) {
    if (state.drawerMode === "return") {
        state.returnCart =
            state.returnCart.filter(
                (item) =>
                    item.cartKey !== cartKey
            );
    } else {
        state.orderCart =
            state.orderCart.filter(
                (item) =>
                    item.cartKey !== cartKey
            );
    }

    saveCart();
    renderDrawerCart();
    renderCart();
    renderProducts();
    updateSummary();

    triggerHaptic("warning");
}

function bindEvents() {
    console.log("bindEvents запущена");
   if (elements.productSearch) {
    elements.productSearch.addEventListener(
        "input",
        () => {
            state.productSearchQuery =
                elements.productSearch.value.trim();

            renderProducts();
        }
    );
}

    const historyButton =
    document.getElementById(
        "historyButton"
    );

if (historyButton) {
    historyButton.addEventListener(
        "click",
        openHistory
    );
}

    if (elements.floatingCartButton) {
        elements.floatingCartButton.onclick =
            openCartDrawer;
    }

    if (elements.cartDrawerClose) {
        elements.cartDrawerClose.onclick =
            closeCartDrawer;
    }

    if (elements.cartDrawerOverlay) {
        elements.cartDrawerOverlay.onclick =
            closeCartDrawer;
    }

    if (elements.drawerSendButton) {
        elements.drawerSendButton.onclick =
            sendOrder;
    }

    if (elements.shopSearch) {
        elements.shopSearch.addEventListener(
            "input",
            renderShopSearchResults
        );

        elements.shopSearch.addEventListener(
            "focus",
            renderShopSearchResults
        );
    }

    if (elements.clearSelectedShopButton) {
        elements.clearSelectedShopButton.addEventListener(
            "click",
            clearSelectedShop
        );
    }
    
    const priorityProductsButton =
    document.getElementById(
        "priorityProductsButton"
    );

const priorityDrawerClose =
    document.getElementById(
        "priorityDrawerClose"
    );

const priorityDrawerOverlay =
    document.getElementById(
        "priorityDrawerOverlay"
    );

console.log(
    "🔥 Priority button:",
    priorityProductsButton
);

if (priorityProductsButton) {
    priorityProductsButton.addEventListener(
        "click",
        () => {
            console.log(
                "🔥 Нажата кнопка Продати"
            );

            openPriorityDrawer();
        }
    );
}

if (priorityDrawerClose) {
    priorityDrawerClose.addEventListener(
        "click",
        closePriorityDrawer
    );
}

if (priorityDrawerOverlay) {
    priorityDrawerOverlay.addEventListener(
        "click",
        closePriorityDrawer
    );
}



    document
    .querySelectorAll(".operation-button")
    .forEach((button) => {
        button.addEventListener("click", () => {
            setActiveOperation(
                button.dataset.operation
            );
        });
    });

 document
    .querySelectorAll(".invoice-form-button")
    .forEach((button) => {
        button.addEventListener("click", () => {
            setInvoiceForm(
                button.dataset.invoiceForm
            );
        });
    });

// Restore the last invoice form chosen on this device.
try {
    const savedInvoiceForm = localStorage.getItem("viar_invoice_form_preference_v1");
    if (savedInvoiceForm === "1" || savedInvoiceForm === "2") {
        state.invoiceForm = savedInvoiceForm;
    }
} catch (error) {
    console.warn("Не вдалося відновити форму накладної", error);
}
setInvoiceForm(state.invoiceForm);

    document.addEventListener(
        "click",
        (event) => {
            const clickedInsideShopPicker =
                event.target.closest(".shop-picker");

            if (!clickedInsideShopPicker) {
                elements.shopSearchResults?.classList.remove(
                    "show"
                );
            }
        }
    );

    let touchStartY = 0;
    let touchStartX = 0;

    document.addEventListener(
        "touchstart",
        (event) => {
            const touch = event.touches[0];

            if (!touch) {
                return;
            }

            touchStartY = touch.clientY;
            touchStartX = touch.clientX;
        },
        {
            passive: true
        }
    );

    document.addEventListener(
        "touchmove",
        (event) => {
            const touch = event.touches[0];

            if (!touch) {
                return;
            }

            const distanceY = Math.abs(
                touch.clientY - touchStartY
            );

            const distanceX = Math.abs(
                touch.clientX - touchStartX
            );

            if (distanceY > 10 || distanceX > 10) {
                hideProductSearch();
            }
        },
        {
            passive: true
        }
    );

    document.addEventListener("click", (event) => {
    const button = event.target.closest(
        ".drawer-mode-button"
    );

    if (!button) {
        return;
    }

    const selectedMode =
        button.dataset.drawerMode;

    if (
        selectedMode !== "order" &&
        selectedMode !== "return"
    ) {
        console.error(
            "Неправильный режим:",
            selectedMode
        );

        return;
    }

    const drawerOrderComment =
    document.getElementById("drawerOrderComment");

const legacyOrderComment =
    document.getElementById("orderComment");

const orderCommentKey="viar-order-comment-v1833-"+(telegram?.initDataUnsafe?.user?.id??"unknown");
try {
    if(drawerOrderComment && (state.orderCart.length||state.returnCart.length)) {
        drawerOrderComment.value=localStorage.getItem(orderCommentKey)||"";
        if(legacyOrderComment)legacyOrderComment.value=drawerOrderComment.value;
    } else localStorage.removeItem(orderCommentKey);
} catch {}
drawerOrderComment?.addEventListener(
    "input",
    () => {
        if (legacyOrderComment) {
            legacyOrderComment.value =
                drawerOrderComment.value;
        }
        try {localStorage.setItem(orderCommentKey,drawerOrderComment.value);}catch{}
    }
);


    document
        .querySelectorAll(".drawer-mode-button")
        .forEach((item) => {
            item.classList.toggle(
                "active",
                item === button
            );
        });

    state.drawerMode = selectedMode;
    state.activeMode = selectedMode;

    console.log(
        "Выбран режим:",
        selectedMode
    );

    renderProducts();
    renderCart();
    renderDrawerCart();
});

    if (elements.clearCartButton) {
        elements.clearCartButton.addEventListener(
            "click",
            clearCart
        );
    }

    if (elements.sendOrderButton) {
        elements.sendOrderButton.addEventListener(
            "click",
            sendOrder
        );
    }

    if (elements.productModalClose) {
        elements.productModalClose.addEventListener(
            "click",
            closeProductModal
        );
    }

    if (elements.productModalOverlay) {
        elements.productModalOverlay.addEventListener(
            "click",
            closeProductModal
        );
    }


    const adminButton =
    document.getElementById("adminButton");

if (adminButton) {
    adminButton.addEventListener(
        "click",
        openAdminPanel
    );
}

const closeAdminButton =
    document.getElementById("closeAdminButton");

if (closeAdminButton) {
    closeAdminButton.addEventListener(
        "click",
        closeAdminPanel
    );
}

const stockHistoryButton =
    document.getElementById(
        "stockHistoryButton"
    );

if (stockHistoryButton) {
    stockHistoryButton.addEventListener(
        "click",
        () => {
            const container =
                document.getElementById(
                    "stockHistoryContainer"
                );

            if (
                container &&
                !container.hidden
            ) {
                container.hidden = true;
                return;
            }

            loadStockHistory();
        }
    );
}

const loadAdminFinanceButton =
    document.getElementById(
        "loadAdminFinanceButton"
    );

if (loadAdminFinanceButton) {
    loadAdminFinanceButton.addEventListener(
        "click",
        loadAdminFinance
    );
}

const openRepresentativeProfileButton =
    document.getElementById(
        "openRepresentativeProfileButton"
    );

if (openRepresentativeProfileButton) {
    openRepresentativeProfileButton
        .addEventListener(
            "click",
            async () => {

                const select =
                    document.getElementById(
                        "adminSalesRepresentative"
                    );

                if (
                    !select ||
                    !select.value
                ) {
                    alert(
                        "Оберіть торгового"
                    );

                    return;
                }

                const profile =
                    await loadAdminRepresentativeProfile(
                        Number(
                            select.value
                        )
                    );

                if (!profile) {
                    alert(
                        "Не вдалося завантажити профіль"
                    );

                    return;
                }

                openAdminRepresentativeProfile(
                    profile
                );
            }
        );
}

const saveSalesAdjustmentButton =
    document.getElementById(
        "saveSalesAdjustmentButton"
    );

if (saveSalesAdjustmentButton) {
    saveSalesAdjustmentButton.addEventListener(
        "click",
        saveSalesAdjustment
    );
}

const profileButton =
    document.getElementById(
        "profileButton"
    );

if (profileButton) {
    profileButton.addEventListener(
        "click",
        openProfile
    );
}

const closeProfileButton =
    document.getElementById(
        "closeProfileButton"
    );

if (closeProfileButton) {
    closeProfileButton.addEventListener(
        "click",
        closeProfile
    );
}

const adminStockSearch =
    document.getElementById("adminStockSearch");

if (adminStockSearch) {
    adminStockSearch.addEventListener(
        "input",
        renderAdminStocks
    );
}

    if (elements.largeTextToggle) {
        const toggleLargeText = (event) => {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            document.body.classList.toggle(
                "large-text-mode"
            );

            const enabled =
                document.body.classList.contains(
                    "large-text-mode"
                );

            elements.largeTextToggle.textContent =
                enabled
                    ? "🔎 Обычный текст"
                    : "🔎 Крупный текст";

            localStorage.setItem(
                "viar-large-text",
                enabled ? "1" : "0"
            );

            console.log(
                "Крупный текст:",
                enabled
            );
        };

        /*
         * Используем только click.
         * Не нужно одновременно onclick и touchend,
         * иначе на телефоне переключение может
         * сработать два раза подряд.
         */
        elements.largeTextToggle.addEventListener(
            "click",
            toggleLargeText
        );
    }
}

function renderPriorityProducts() {
   const priorityProductsList =
    document.getElementById(
        "priorityProductsList"
    );

const priorityProductsEmpty =
    document.getElementById(
        "priorityProductsEmpty"
    );

if (
    !priorityProductsList ||
    !priorityProductsEmpty
) {
    console.error(
        "🔥 Не найден список PriorityProducts"
    );

    return;
}

    const activeItems =
        priorityProducts.filter(
            item => item.isActive !== false
        );

    priorityProductsList.innerHTML = "";

    if (activeItems.length === 0) {
        priorityProductsEmpty.hidden = false;
        return;
    }

    priorityProductsEmpty.hidden = true;

    activeItems.forEach((priorityItem) => {

        const article =
            String(
                priorityItem.article || ""
            ).trim();

        const product =
            products.find(
                item =>
                    String(item.article || "").trim() ===
                    article
            );

        if (!product) {
            console.warn(
                `🔥 Товар не найден: ${article}`
            );

            return;
        }

        const targetPieces =
            Math.max(
                1,
                Number(
                    priorityItem.targetPieces || 1
                )
            );

        const existingCartItem =
            state.orderCart.find(
                item =>
                    String(item.article || "").trim() ===
                        article &&
                    item.unit === "шт"
            );

        const cartQuantity =
            existingCartItem
                ? Number(existingCartItem.quantity || 0)
                : 0;

        const card =
            document.createElement("div");

        card.className =
            "priority-product-card";

        card.innerHTML = `
            <div class="priority-product-info">

                <strong class="priority-product-name">
                    🔥 ${escapeHtml(product.name)}
                </strong>

                <span class="priority-product-target">
                    Треба продати:
                    <b>
                        ${formatQuantity(targetPieces)} шт
                    </b>
                </span>

                ${
                    cartQuantity > 0
                        ? `
                            <span class="priority-product-cart-status">
                                У кошику:
                                <b>
                                    ${formatQuantity(cartQuantity)} шт
                                </b>
                            </span>
                        `
                        : ""
                }

            </div>

            <div class="priority-product-actions">

                <div class="priority-quantity-control">

                    <button
                        type="button"
                        class="priority-quantity-minus"
                    >
                        −
                    </button>

                    <input
                        type="number"
                        class="priority-quantity-input"
                        min="1"
                        step="1"
                        value="${
                            cartQuantity > 0
                                ? cartQuantity
                                : 1
                        }"
                    >

                    <button
                        type="button"
                        class="priority-quantity-plus"
                    >
                        +
                    </button>

                </div>

                <button
                    type="button"
                    class="priority-add-button"
                >
                    ${
                        cartQuantity > 0
                            ? "Оновити"
                            : "У кошик"
                    }
                </button>

            </div>
        `;

        const input =
            card.querySelector(
                ".priority-quantity-input"
            );

        const minusButton =
            card.querySelector(
                ".priority-quantity-minus"
            );

        const plusButton =
            card.querySelector(
                ".priority-quantity-plus"
            );

        const addButton =
            card.querySelector(
                ".priority-add-button"
            );


        minusButton?.addEventListener(
            "click",
            () => {
                let value =
                    Number(input.value || 1);

                value =
                    Math.max(
                        1,
                        Math.round(value - 1)
                    );

                input.value =
                    String(value);
            }
        );


        plusButton?.addEventListener(
            "click",
            () => {
                let value =
                    Number(input.value || 1);

                value =
                    Math.max(
                        1,
                        Math.round(value + 1)
                    );

                input.value =
                    String(value);
            }
        );


        addButton?.addEventListener(
            "click",
            () => {
                const quantity =
                    Math.max(
                        1,
                        Math.round(
                            Number(
                                input.value || 1
                            )
                        )
                    );

                addPriorityProductToOrder(
                    product,
                    quantity
                );

                renderPriorityProducts();
            }
        );


        priorityProductsList
            .appendChild(card);
    });
}

function addPriorityProductToOrder(
    product,
    quantity
) {
    if (
        !product ||
        !Number.isFinite(quantity) ||
        quantity <= 0
    ) {
        return;
    }

    const article =
        String(
            product.article || ""
        ).trim();

    const existingItem =
        state.orderCart.find(
            item =>
                String(item.article || "").trim() ===
                    article &&
                item.unit === "шт"
        );

    if (existingItem) {
        existingItem.quantity =
            roundQuantity(quantity);

        existingItem.price =
            getProductPrice(product);

        existingItem.approximateWeightPerPiece =
            Number(
                product.approximateWeightPerPiece || 0
            );
    }
    else {
        state.orderCart.push({
            cartKey:
                `${product.id}-шт`,

            productId:
                product.id,

            article:
                product.article,

            name:
                product.name,

            unit:
                "шт",

            quantity:
                roundQuantity(quantity),

            price:
                getProductPrice(product),

            approximateWeightPerPiece:
                Number(
                    product.approximateWeightPerPiece || 0
                )
        });
    }

    saveCart();

    renderCart();
    renderProducts();
    updateSummary();
    renderDrawerCart();

    showToast(
        `🔥 ${product.name} додано в замовлення`,
        "success"
    );

    triggerHaptic(
        "success"
    );
}


function canAddProductByStock(product) {
    const stock =
        Number(product.stock || 0);

    const unit =
        String(
            product.unit1C ||
            product.unit ||
            ""
        )
            .trim()
            .toLowerCase();

    // Штучный товар
    if (unit === "шт") {
        return stock > 0;
    }

    // Весовой товар
    if (unit === "кг") {
        return stock >= 0.100;
    }

    return true;
}

function openAdminRepresentativeProfile(profile) {
    const panel =
        document.getElementById(
            "profilePanel"
        );

    const content =
        document.getElementById(
            "profileContent"
        );

    if (!panel || !content) {
        return;
    }

    panel.hidden = false;

    document.body.classList.add(
        "profile-open"
    );

    const firstLetter =
        (profile.name || "?")
            .trim()
            .charAt(0)
            .toUpperCase();

    const salesToday =
        Number(
            profile.salesToday || 0
        );

    const salesMonth =
        Number(
            profile.salesMonth || 0
        );

    const ordersToday =
        Number(
            profile.ordersToday || 0
        );

    const ordersMonth =
        Number(
            profile.ordersMonth || 0
        );

    const salesPlan =
        Number(
            profile.salesPlan || 0
        );

    const planPercent =
        salesPlan > 0
            ? Math.min(
                100,
                Math.round(
                    salesMonth /
                    salesPlan *
                    100
                )
            )
            : 0;

    const remainingPlan =
    Math.max(
        0,
        salesPlan - salesMonth
    );       
    
    const now =
    new Date();

const currentMonth =
    `${now.getFullYear()}-` +
    `${String(
        now.getMonth() + 1
    ).padStart(2, "0")}`;

    const recentSales =
        Array.isArray(profile.recentSales)
            ? profile.recentSales
            : [];

    const recentSalesHtml =
        recentSales.length > 0
            ? recentSales
                .map(sale => {

                    const date =
                        new Date(
                            sale.createdAt
                        );

                    const dateText =
                        date.toLocaleString(
                            "uk-UA",
                            {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit"
                            }
                        );

return `
    <div class="profile-sale-item">

        <div class="profile-sale-main">

            <strong>
                ${escapeHtml(
                    sale.shopName ||
                    "Торгова точка"
                )}
            </strong>

            <small>
                ${escapeHtml(dateText)}
            </small>

        </div>

        <div class="profile-sale-amount">

            ${formatMoney(
                Number(
                    sale.totalAmount || 0
                )
            )}

            <span>грн</span>

        </div>

    </div>
`;
                })
                .join("")
            : `
                <div class="profile-empty-sales">
                    Продажів поки немає
                </div>
            `;

    content.innerHTML = `
        <div class="profile-user-card">

            <div class="profile-avatar">
                ${escapeHtml(firstLetter)}
            </div>

            <div class="profile-user-info">

                <div class="profile-user-name">
                    ${escapeHtml(
                        profile.name ||
                        "Торговий представник"
                    )}
                </div>

                <div class="profile-user-username">
                    ${
                        profile.username
                            ? "@" +
                              escapeHtml(
                                  profile.username
                              )
                            : "Telegram ID: " +
                              escapeHtml(
                                  String(
                                      profile.telegramId
                                  )
                              )
                    }
                </div>

            </div>

        </div>


        <div class="profile-section-title">
            📊 Продажі
        </div>

<div class="profile-period-card">

    <div class="profile-period-tabs">

        <button
            type="button"
            class="profile-period-tab active"
            id="profileMonthModeButton"
        >
            Місяць
        </button>

        <button
            type="button"
            class="profile-period-tab"
            id="profileCustomModeButton"
        >
            Період
        </button>

    </div>

    <div
        class="profile-period-month"
        id="profileMonthControls"
    >
        <input
            type="month"
            id="profileMonthInput"
            value="${currentMonth}"
        >
    </div>

    <div
        class="profile-period-custom"
        id="profileCustomControls"
        hidden
    >

        <label>
            <span>Від</span>

            <input
                type="date"
                id="profileDateFrom"
            >
        </label>

        <label>
            <span>До</span>

            <input
                type="date"
                id="profileDateTo"
            >
        </label>

        <button
            type="button"
            id="profileApplyPeriodButton"
            class="profile-apply-period-button"
        >
            Показати
        </button>

    </div>

</div>

        <div class="profile-stats-grid">

    <div class="profile-stat-box">

        <div class="profile-stat-icon">
            ☀️
        </div>

        <div class="profile-stat-label">
            Сьогодні
        </div>

        <div class="profile-stat-number">
            ${formatMoney(salesToday)}
            <span>грн</span>
        </div>

        <div class="profile-stat-secondary">
            ${ordersToday}
            замовлень
        </div>

    </div>

          <div class="profile-stat-box">

    <div class="profile-stat-icon">
        📅
    </div>

    <div
        class="profile-stat-label"
        id="profilePeriodLabel"
    >
        Поточний місяць
    </div>

    <div
        class="profile-stat-number"
        id="profilePeriodSales"
    >
        ${formatMoney(salesMonth)}
        <span>грн</span>
    </div>

    <div
        class="profile-stat-secondary"
        id="profilePeriodOrders"
    >
        ${ordersMonth}
        замовлень
    </div>

</div>


<div class="profile-section-title">
    🎯 План продажів
</div>

<div class="profile-plan-card">

    <div class="profile-plan-row">

        <div>
            <div class="profile-plan-value">
                ${formatMoney(salesMonth)} грн
            </div>

            <div class="profile-plan-caption">
                Продано за місяць
            </div>
        </div>

        <div class="profile-plan-right">

            <strong>
                ${planPercent}%
            </strong>

            <span>
                з ${formatMoney(salesPlan)} грн
            </span>

        </div>

    </div>

    <div class="profile-progress">
        <div
            class="profile-progress-fill"
            style="width: ${planPercent}%"
        ></div>
    </div>

    <div class="profile-plan-remaining">
        Залишилось:
        <strong>
            ${formatMoney(remainingPlan)} грн
        </strong>
    </div>

</div>


        <div class="profile-section-title">
            📦 Останні продажі
        </div>


        <div
    class="profile-sales-list"
    id="profileSalesList"
>
    ${recentSalesHtml}
</div>

      
`;

bindProfilePeriodControls();
}

function renderProfilePeriodSales(
    sales
) {
    const container =
        document.getElementById(
            "profileSalesList"
        );

    if (!container) {
        return;
    }

    if (
        !Array.isArray(sales) ||
        sales.length === 0
    ) {
        container.innerHTML = `
            <div class="profile-empty-sales">
                Продажів за цей період немає
            </div>
        `;

        return;
    }

    container.innerHTML =
        sales
            .map(sale => {
                let dateText = "";

                if (sale.createdAt) {
                    const date =
                        new Date(
                            sale.createdAt
                        );

                    dateText =
                        date.toLocaleString(
                            "uk-UA",
                            {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit"
                            }
                        );
                }

                return `
                    <div class="profile-sale-item">

                        <div class="profile-sale-main">

                            <strong>
                                ${escapeHtml(
                                    sale.shopName ||
                                    "Торгова точка"
                                )}
                            </strong>

                            <small>
                                ${escapeHtml(
                                    dateText
                                )}
                            </small>

                        </div>

                        <div class="profile-sale-amount">

                            ${formatMoney(
                                Number(
                                    sale.totalAmount ||
                                    0
                                )
                            )}

                            <span>
                                грн
                            </span>

                        </div>

                    </div>
                `;
            })
            .join("");
}

async function loadAdminRepresentatives() {
    const select =
        document.getElementById(
            "adminSalesRepresentative"
        );

    if (!select) {
        return;
    }

    select.innerHTML = `
        <option value="">
            Завантаження...
        </option>
    `;

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/admin/representatives`,
            {
                method: "GET",

                headers: {
                    "X-Telegram-Init-Data":
                        window.Telegram
                            ?.WebApp
                            ?.initData || ""
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status}`
            );
        }

        const representatives =
            await response.json();

        select.innerHTML = "";

        representatives
            .filter(rep =>
                rep.isActive !== false
            )
            .forEach(rep => {
                const option =
                    document.createElement(
                        "option"
                    );

                option.value =
                    String(
                        rep.telegramId
                    );

                option.textContent =
                    rep.username
                        ? `${rep.name} (@${rep.username})`
                        : rep.name;

                select.appendChild(
                    option
                );
            });

        if (
            representatives.length === 0
        ) {
            select.innerHTML = `
                <option value="">
                    Торгових немає
                </option>
            `;
        }
    }
    catch (error) {
        console.error(
            "Ошибка загрузки торговых:",
            error
        );

        select.innerHTML = `
            <option value="">
                Не вдалося завантажити
            </option>
        `;
    }
}

const ADMIN_SECTION_IDS = {
    stocks: "adminStocksSection", routes: "adminRouteReportSection",
    sales: "adminSalesSection", finance: "adminFinanceSection"
};
function showAdminSection(section) {
    const home = document.getElementById("adminHome");
    const toolbar = document.getElementById("adminSectionToolbar");
    if (home) home.hidden = Boolean(section);
    if (toolbar) toolbar.hidden = !section;
    Object.entries(ADMIN_SECTION_IDS).forEach(([name, id]) => {
        const el = document.getElementById(id);
        if (el) el.hidden = name !== section;
    });
    if (section === "stocks") renderAdminStocks();
    const panel = document.getElementById("adminPanel");
    if (panel) panel.scrollTop = 0;
}
document.querySelectorAll("[data-admin-section]").forEach(button => {
    button.addEventListener("click", () => showAdminSection(button.dataset.adminSection));
});
document.getElementById("adminBackButton")?.addEventListener("click", () => showAdminSection(null));

function openAdminPanel() {
    const panel =
        document.getElementById(
            "adminPanel"
        );

    if (!panel) {
        return;
    }

    panel.hidden = false;

    showAdminSection(null);

    loadAdminRepresentatives();
    initializeAdminRouteReport();
}

function closeAdminPanel() {
    const panel =
        document.getElementById("adminPanel");

    if (!panel) {
        return;
    }

    panel.hidden = true;
    showAdminSection(null);
}

async function loadAdminRepresentativeProfile(
    telegramId
) {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/admin/representatives/${telegramId}/profile`,
            {
                method: "GET",

                headers: {
                    "X-Telegram-Init-Data":
                        window.Telegram
                            ?.WebApp
                            ?.initData || ""
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status}`
            );
        }

        return await response.json();
    }
    catch (error) {
        console.error(
            "Ошибка загрузки профиля торгового:",
            error
        );

        return null;
    }
}

let adminStockFilter = "all";
function getAdminStockThreshold() {
    const value = Number(document.getElementById("adminStockThreshold")?.value);
    return Number.isFinite(value) && value > 0 ? value : 5;
}
document.querySelectorAll("[data-stock-filter]").forEach(button => {
    button.addEventListener("click", () => {
        adminStockFilter = button.dataset.stockFilter;
        document.querySelectorAll("[data-stock-filter]").forEach(item => {
            const active = item.dataset.stockFilter === adminStockFilter;
            item.classList.toggle("active", active);
            item.setAttribute("aria-pressed", String(active));
        });
        const threshold = document.getElementById("adminStockThresholdWrap");
        if (threshold) threshold.hidden = adminStockFilter !== "low";
        renderAdminStocks();
    });
});
document.getElementById("adminStockThreshold")?.addEventListener("input", renderAdminStocks);

function renderAdminStocks() {
    const container =
        document.getElementById("adminStockList");

    const searchInput =
        document.getElementById("adminStockSearch");

    if (!container) {
        return;
    }

    const query =
        normalizeText(
            searchInput?.value || ""
        );

    const filtered =
        products.filter(product => {
            const stock = Number(product.stock);
            if (adminStockFilter === "zero" && !(Number.isFinite(stock) && stock === 0)) return false;
            if (adminStockFilter === "low" && !(Number.isFinite(stock) && stock > 0 && stock <= getAdminStockThreshold())) return false;
            if (!query) {
                return true;
            }

            const searchable =
                normalizeText(
                    [
                        product.name,
                        product.nameRu,
                        product.orderName,
                        product.article,
                        product.searchAliases
                    ]
                        .filter(Boolean)
                        .join(" ")
                );

            return searchable.includes(query);
        });

    container.innerHTML = "";
    const count = document.getElementById("adminStockCount");
    const visible = (query || adminStockFilter !== "all") ? filtered : filtered.slice(0, 30);
    if (count) count.textContent =
        `Знайдено: ${filtered.length} · Показано: ${visible.length}` +
        (!query && filtered.length > visible.length ? " · Введіть назву для пошуку решти товарів." : "");

    visible.forEach(product => {
        const item =
            document.createElement("div");

        item.className =
            "admin-stock-item";

        item.innerHTML = `
            <div class="admin-stock-info">
                <strong>
                    ${escapeHtml(product.name)}
                </strong>

                <span>
                    Артикул: ${escapeHtml(product.article)}
                </span>

                <span>
                    Остаток:
                    ${formatStock(product.stock)}
                    ${product.stockUnit || product.unit1C || "кг"}
                </span>
            </div>

            <button
                type="button"
                class="admin-stock-edit"
                data-article="${escapeHtml(product.article)}"
            >
                Изменить
            </button>
        `;

        const editButton =
    item.querySelector(
        ".admin-stock-edit"
    );

    if (editButton) {
    editButton.addEventListener(
        "click",
        () => {
            updateProductStock(
                product
            );
        }
    );
}

        container.appendChild(item);
    });
}

let stockModalResolve = null;
function askAdminStockValue(product, currentStock, unit) {
    return new Promise(resolve => {
        const modal = document.getElementById("adminStockModal");
        const input = document.getElementById("adminStockModalInput");
        if (!modal || !input) { resolve(null); return; }
        stockModalResolve = resolve;
        document.getElementById("adminStockModalTitle").textContent = product.name;
        document.getElementById("adminStockModalCurrent").textContent =
            `Артикул: ${product.article} · Зараз: ${formatStock(currentStock)} ${unit}`;
        input.value = String(currentStock);
        modal.hidden = false;
        input.focus();
        input.select();
    });
}
function closeAdminStockModal(value = null) {
    document.getElementById("adminStockModal").hidden = true;
    const resolve = stockModalResolve;
    stockModalResolve = null;
    if (resolve) resolve(value);
}
document.getElementById("adminStockForm")?.addEventListener("submit", e => {
    e.preventDefault();
    closeAdminStockModal(document.getElementById("adminStockModalInput").value);
});
document.querySelectorAll("[data-close-stock-modal]").forEach(el =>
    el.addEventListener("click", () => closeAdminStockModal()));

async function updateProductStock(product) {
    const currentStock =
        Number(product.stock || 0);

    const unit =
        product.stockUnit ||
        product.unit1C ||
        "кг";

    const enteredValue = await askAdminStockValue(product, currentStock, unit);

    if (enteredValue === null) {
        return;
    }

    const normalizedValue =
        enteredValue
            .trim()
            .replace(",", ".");

    const newStock =
        Number(normalizedValue);

    if (
        !Number.isFinite(newStock) ||
        newStock < 0
    ) {
        if (typeof showToast === "function") showToast("Введіть коректний залишок", "error");

        return;
    }

    const tgUser =
        window.Telegram?.WebApp
            ?.initDataUnsafe
            ?.user;

    const telegramId =
        tgUser?.id
            ? String(tgUser.id)
            : "";

    const userName =
        [
            tgUser?.first_name,
            tgUser?.last_name
        ]
            .filter(Boolean)
            .join(" ");

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/stocks/${encodeURIComponent(product.article)}`,
            {
                method: "PUT",

headers: {
    "Content-Type":
        "application/json",

    "X-Telegram-Init-Data":
        window.Telegram
            ?.WebApp
            ?.initData || ""
},

                body: JSON.stringify({
                    stock: newStock,

                    telegramId:
                        telegramId,

                    userName:
                        userName,

                    comment:
                        "Ручная корректировка"
                })
            }
        );

        const result =
            await response.json();

        if (!response.ok) {
            throw new Error(
                result?.message ||
                `Ошибка API: ${response.status}`
            );
        }

        // Сразу обновляем остаток
        // в текущем массиве товаров
        product.stock =
            newStock;

        // Refresh only the edited row to preserve list and scroll position.
        const row = [...document.querySelectorAll("#adminStockList .admin-stock-edit")]
            .find(btn => btn.dataset.article === String(product.article))?.closest(".admin-stock-item");
        const stockSpan = row?.querySelector(".admin-stock-info span:last-child");
        if (stockSpan) stockSpan.textContent = `Залишок: ${formatStock(newStock)} ${unit}`;
        if (adminStockFilter !== "all") {
            const panel = document.getElementById("adminPanel");
            const scroll = panel?.scrollTop ?? 0;
            renderAdminStocks();
            if (panel) panel.scrollTop = scroll;
        }
        renderProducts();
        if (typeof showToast === "function") showToast("Залишок оновлено", "success");
    }
    catch (error) {
        console.error(
            "Ошибка изменения остатка:",
            error
        );

        alert(
            "Не удалось изменить остаток:\n" +
            (error?.message || error)
        );
    }
}

async function loadMyProfile() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/profile/me`,
            {
                method: "GET",
                signal: controller.signal,

                headers: {
                    "X-Telegram-Init-Data":
                        window.Telegram?.WebApp?.initData || ""
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {
            console.error(
                "Ошибка загрузки профиля:",
                response.status
            );

            return null;
        }

        return await response.json();
    }
    catch (error) {
        console.error(
            "Ошибка loadMyProfile:",
            error
        );

        return null;
    } finally { clearTimeout(timeout); }
}

async function openProfile() {
    if (typeof window.viarOpenPersonalProfile === "function") {
        return window.viarOpenPersonalProfile();
    }
    return openLegacyProfile();
}

async function openLegacyProfile() {
    const panel =
        document.getElementById(
            "profilePanel"
        );

    const content =
        document.getElementById(
            "profileContent"
        );

    if (!panel || !content) {
        return;
    }

    panel.hidden = false;

    document.body.classList.add(
        "profile-open"
    );

    content.innerHTML = `
        <div class="profile-loading">
            Завантаження профілю...
        </div>
    `;

    const profile =
        await loadMyProfile();

    if (!profile) {
        content.innerHTML = `
            <div class="profile-error">
                Не вдалося завантажити профіль
            </div>
            <button type="button" id="profileRetry">Повторити</button>
        `;

        document.getElementById("profileRetry")?.addEventListener("click", openProfile);
        return;
    }

    const firstLetter =
        (profile.name || "?")
            .trim()
            .charAt(0)
            .toUpperCase();

    const salesToday =
        Number(
            profile.salesToday || 0
        );

    const salesMonth =
        Number(
            profile.salesMonth || 0
        );

    const ordersToday =
        Number(
            profile.ordersToday || 0
        );

    const ordersMonth =
        Number(
            profile.ordersMonth || 0
        );

    const salesPlan =
        Number(
            profile.salesPlan || 0
        );

    const planPercent =
        salesPlan > 0
            ? Math.min(
                100,
                Math.round(
                    salesMonth /
                    salesPlan *
                    100
                )
            )
            : 0;

    const now =
    new Date();

const currentMonth =
    `${now.getFullYear()}-` +
    `${String(
        now.getMonth() + 1
    ).padStart(2, "0")}`;        

           const recentSales =
    Array.isArray(profile.recentSales)
        ? profile.recentSales
        : [];

const recentSalesHtml =
    recentSales.length > 0
        ? recentSales
            .map(sale => {

                let dateText = "";

                if (sale.createdAt) {
                    const date =
                        new Date(
                            sale.createdAt
                        );

                    dateText =
                        date.toLocaleString(
                            "uk-UA",
                            {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit"
                            }
                        );
                }

return `
    <div
        class="profile-sale-item"
        style="color: #17191c !important;"
    >

        <div
            class="profile-sale-main"
            style="color: #17191c !important;"
        >
            <strong
                style="
                    color: #17191c !important;
                    display: block;
                "
            >
                ${escapeHtml(
                    sale.shopName ||
                    "Торгова точка"
                )}
            </strong>

            <small
                style="
                    color: #8f949b !important;
                    display: block;
                    margin-top: 4px;
                "
            >
                ${escapeHtml(dateText)}
            </small>
        </div>

        <div
            class="profile-sale-amount"
            style="
                color: #17191c !important;
                font-weight: 800;
            "
        >
            ${formatMoney(
                Number(
                    sale.totalAmount || 0
                )
            )}

            <span
                style="color: #8f949b !important;"
            >
                грн
            </span>
        </div>

    </div>
`;
            })
            .join("")
        : `
            <div class="profile-empty-sales">
                Продажів поки немає
            </div>
        `;


content.innerHTML = `

    <div class="profile-user-card">

        <div class="profile-avatar">
            ${escapeHtml(firstLetter)}
        </div>

        <div class="profile-user-info">

            <div class="profile-user-name">
                ${escapeHtml(
                    profile.name ||
                    "Торговий представник"
                )}
            </div>

            <div class="profile-user-username">
                ${
                    profile.username
                        ? "@" +
                          escapeHtml(
                              profile.username
                          )
                        : "Telegram"
                }
            </div>

        </div>

    </div>


    <div class="profile-section-title">
        📊 Продажі
    </div>

    <div class="profile-period-card">

    <div class="profile-period-tabs">

        <button
            type="button"
            class="profile-period-tab active"
            id="profileMonthModeButton"
        >
            Місяць
        </button>

        <button
            type="button"
            class="profile-period-tab"
            id="profileCustomModeButton"
        >
            Період
        </button>

    </div>

    <div
        class="profile-period-month"
        id="profileMonthControls"
    >
        <input
            type="month"
            id="profileMonthInput"
            value="${currentMonth}"
        >
    </div>

    <div
        class="profile-period-custom"
        id="profileCustomControls"
        hidden
    >

        <label>
            <span>Від</span>

            <input
                type="date"
                id="profileDateFrom"
            >
        </label>

        <label>
            <span>До</span>

            <input
                type="date"
                id="profileDateTo"
            >
        </label>

        <button
            type="button"
            id="profileApplyPeriodButton"
            class="profile-apply-period-button"
        >
            Показати
        </button>

    </div>

</div>

    <div class="profile-stats-grid">

        <div class="profile-stat-box">

            <div class="profile-stat-icon">
                ☀️
            </div>

            <div class="profile-stat-label">
                Сьогодні
            </div>

            <div class="profile-stat-number">
                ${formatMoney(salesToday)}
                <span>грн</span>
            </div>

            <div class="profile-stat-secondary">
                ${ordersToday}
                замовлень
            </div>

        </div>


        <div class="profile-stat-box">

            <div class="profile-stat-icon">
                📅
            </div>

            <div
    class="profile-stat-label"
    id="profilePeriodLabel"
>
    Поточний місяць
</div>

<div
    class="profile-stat-number"
    id="profilePeriodSales"
>
    ${formatMoney(salesMonth)}
    <span>грн</span>
</div>

<div
    class="profile-stat-secondary"
    id="profilePeriodOrders"
>
    ${ordersMonth}
    замовлень
</div>
        </div>

    </div>


    <div class="profile-section-title">
        🎯 План продажів
    </div>

    <div class="profile-plan-card">

        <div class="profile-plan-row">

            <div>
                <div class="profile-plan-value">
                    ${formatMoney(salesMonth)}
                </div>

                <div class="profile-plan-caption">
                    виконано
                </div>
            </div>

            <div class="profile-plan-right">

                <strong>
                    ${planPercent}%
                </strong>

                <span>
                    з ${formatMoney(salesPlan)} грн
                </span>

            </div>

        </div>

        <div class="profile-progress">
            <div
                class="profile-progress-fill"
                style="width: ${planPercent}%"
            ></div>
        </div>

    </div>


    <div class="profile-section-title">
        📦 Останні продажі
    </div>

  <div
    class="profile-sales-list"
    id="profileSalesList"
>
    ${recentSalesHtml}
</div>

    <div class="profile-section-title">
        📋 Робота
    </div>

    <div class="profile-menu">

        <button
            type="button"
            class="profile-menu-item"
            id="profileTasksButton"
        >
            <span>📋</span>

            <div>
                <strong>
                    Мої завдання
                </strong>

                <small>
                    Поточні задачі
                </small>
            </div>

            <b>›</b>
        </button>


        <button
            type="button"
            class="profile-menu-item"
            id="profileOrdersButton"
        >
            <span>📦</span>

            <div>
                <strong>
                    Мої замовлення
                </strong>

                <small>
                    Історія продажів
                </small>
            </div>

            <b>›</b>
        </button>

    </div>
`;

bindProfilePeriodControls();

const tasksButton =
    document.getElementById(
        "profileTasksButton"
    );

console.log(
    "profileTasksButton:",
    tasksButton
);

tasksButton?.addEventListener(
    "click",
    () => {
        console.log("Кнопка задач нажата");
        openProfileTasks();
    }
);
}

async function loadMyTasks() {
    const telegramWebApp =
        window.Telegram?.WebApp;

    console.log(
        "loadMyTasks вызван"
    );

    console.log(
        "API_BASE_URL:",
        API_BASE_URL
    );

    console.log(
        "TG initData length:",
        telegramWebApp?.initData?.length || 0
    );

    const url =
        `${API_BASE_URL}/api/profile/tasks`;

    console.log(
        "Запрос задач:",
        url
    );

    const response =
        await fetch(
            url,
            {
                method: "GET",

                headers: {
                    "X-Telegram-Init-Data":
                        telegramWebApp?.initData || ""
                },

                cache: "no-store"
            }
        );

    console.log(
        "Ответ /api/profile/tasks:",
        response.status
    );

    const responseText =
        await response.text();

    console.log(
        "Тело ответа:",
        responseText
    );

    if (!response.ok) {
        throw new Error(
            `Не удалось загрузить задачи: ${response.status}`
        );
    }

    return responseText
        ? JSON.parse(responseText)
        : {};
}

async function openProfileTasks() {
     console.log("openProfileTasks вызван");

    const profileContent =
        document.getElementById(
            "profileContent"
        );

    if (!profileContent) {
        return;
    }

    profileContent.innerHTML = `
        <div class="profile-section-header">
            <button
                type="button"
                class="profile-back-button"
                id="profileTasksBackButton"
            >
                ←
            </button>

            <strong>
                Мої завдання
            </strong>
        </div>

        <div
            class="profile-tasks-list"
            id="profileTasksList"
        >
            <div class="profile-loading">
                ⏳ Завантаження...
            </div>
        </div>
    `;

    document
        .getElementById(
            "profileTasksBackButton"
        )
        ?.addEventListener(
            "click",
            () => {
                openProfile();
            }
        );

    const tasksList =
        document.getElementById(
            "profileTasksList"
        );

    try {
        const data =
            await loadMyTasks();

        const tasks =
            Array.isArray(data.tasks)
                ? data.tasks
                : [];

        if (tasks.length === 0) {
            tasksList.innerHTML = `
                <div class="profile-empty">
                    Активних завдань поки немає
                </div>
            `;

            return;
        }

        tasksList.innerHTML =
            tasks
                .map(
                    task =>
                        createProfileTaskHtml(
                            task
                        )
                )
                .join("");
    }
    catch (error) {
        console.error(
            "Ошибка загрузки задач:",
            error
        );

        tasksList.innerHTML = `
            <div class="profile-empty">
                Не вдалося завантажити завдання
            </div>
        `;
    }
}

function createProfileTaskHtml(task) {
    const target =
        Number(
            task.targetQuantity || 0
        );

    const current =
        Number(
            task.currentQuantity || 0
        );

    const remaining =
        Number(
            task.remainingQuantity || 0
        );

    const percent =
        Math.max(
            0,
            Number(task.progressPercent || 0)
        );

    const products =
        Array.isArray(task.products)
            ? task.products
            : [];

    const productsHtml =
        products
            .map(
                product => `
                    <div class="profile-task-product">
                        <span>
                            ${escapeHtml(
                                product.productName ||
                                product.article ||
                                "Товар"
                            )}
                        </span>
                    </div>
                `
            )
            .join("");

    let dueDateText = "";

    if (task.dueDate) {
        const parts =
            String(task.dueDate)
                .split("-");

        if (parts.length === 3) {
            dueDateText =
                `${parts[2]}.${parts[1]}.${parts[0]}`;
        }
    }

    const isCompleted =
        task.status === "completed";

    return `
        <div class="profile-task-card">
            <div class="profile-task-top">
                <div>
                    <strong>
                        ${isCompleted ? "✅" : "🎯"}
                        ${escapeHtml(
                            task.title ||
                            "Завдання"
                        )}
                    </strong>

                    ${
                        dueDateText
                            ? `
                                <span>
                                    До ${dueDateText}
                                </span>
                            `
                            : ""
                    }
                </div>

                ${
                    isCompleted
                        ? `
                            <span class="profile-task-status completed">
                                Виконано
                            </span>
                        `
                        : `
                            <span class="profile-task-status active">
                                Активне
                            </span>
                        `
                }
            </div>

            ${
                productsHtml
                    ? `
                        <div class="profile-task-products">
                            ${productsHtml}
                        </div>
                    `
                    : ""
            }

            <div class="profile-task-progress-text">
                <strong>
                    ${formatHistoryQuantity(current)}
                    /
                    ${formatHistoryQuantity(target)}
                    ${task.metric === "kg" ? "кг" : task.metric === "money" ? "грн" : "шт"}
                </strong>

                <span>
                    ${percent}%
                </span>
            </div>

            <div class="profile-task-progress-bar">
                <div
                    class="profile-task-progress-fill"
                    style="width: ${Math.min(100,percent)}%"
                ></div>
            </div>

            ${
                !isCompleted
                    ? `
                        <div class="profile-task-remaining">
                            Залишилось:
                            <strong>
                                ${formatHistoryQuantity(
                                    remaining
                                )} ${task.metric === "kg" ? "кг" : task.metric === "money" ? "грн" : "шт"}
                            </strong>
                        </div>
                    `
                    : ""
            }
        </div>
    `;
}

async function loadProfileSalesPeriod(
    from,
    to
) {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/profile/sales` +
            `?from=${encodeURIComponent(from)}` +
            `&to=${encodeURIComponent(to)}`,
            {
                method: "GET",

                headers: {
                    "X-Telegram-Init-Data":
                        window.Telegram
                            ?.WebApp
                            ?.initData || ""
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {
            console.error(
                "Ошибка загрузки продаж:",
                response.status
            );

            return null;
        }

        return await response.json();
    }
    catch (error) {
        console.error(
            "Ошибка loadProfileSalesPeriod:",
            error
        );

        return null;
    }
}

function bindProfilePeriodControls() {
    const monthModeButton =
        document.getElementById(
            "profileMonthModeButton"
        );

    const customModeButton =
        document.getElementById(
            "profileCustomModeButton"
        );

    const monthControls =
        document.getElementById(
            "profileMonthControls"
        );

    const customControls =
        document.getElementById(
            "profileCustomControls"
        );

    const monthInput =
        document.getElementById(
            "profileMonthInput"
        );

    const dateFromInput =
        document.getElementById(
            "profileDateFrom"
        );

    const dateToInput =
        document.getElementById(
            "profileDateTo"
        );

    const applyButton =
        document.getElementById(
            "profileApplyPeriodButton"
        );


    monthModeButton?.addEventListener(
        "click",
        () => {
            monthModeButton
                .classList.add("active");

            customModeButton
                ?.classList.remove("active");

            if (monthControls) {
                monthControls.hidden = false;
            }

            if (customControls) {
                customControls.hidden = true;
            }
        }
    );


    customModeButton?.addEventListener(
        "click",
        () => {
            customModeButton
                .classList.add("active");

            monthModeButton
                ?.classList.remove("active");

            if (monthControls) {
                monthControls.hidden = true;
            }

            if (customControls) {
                customControls.hidden = false;
            }
        }
    );


    monthInput?.addEventListener(
        "change",
        async () => {
            const value =
                monthInput.value;

            if (!value) {
                return;
            }

            const parts =
                value.split("-");

            const year =
                Number(parts[0]);

            const month =
                Number(parts[1]);

            if (!year || !month) {
                return;
            }

            const from =
                `${year}-` +
                `${String(month)
                    .padStart(2, "0")}-01`;

            const lastDay =
                new Date(
                    year,
                    month,
                    0
                ).getDate();

            const to =
                `${year}-` +
                `${String(month)
                    .padStart(2, "0")}-` +
                `${String(lastDay)
                    .padStart(2, "0")}`;

            await updateProfileSalesPeriod(
                from,
                to,
                "За місяць"
            );
        }
    );


    applyButton?.addEventListener(
        "click",
        async () => {
            const from =
                dateFromInput?.value || "";

            const to =
                dateToInput?.value || "";

            if (!from || !to) {
                showToast(
                    "Оберіть дати"
                );

                return;
            }

            if (from > to) {
                showToast(
                    "Невірний період"
                );

                return;
            }

            await updateProfileSalesPeriod(
                from,
                to,
                "За період"
            );
        }
    );
}

async function updateProfileSalesPeriod(
    from,
    to,
    label
) {
    const salesElement =
        document.getElementById(
            "profilePeriodSales"
        );

    const ordersElement =
        document.getElementById(
            "profilePeriodOrders"
        );

    const labelElement =
        document.getElementById(
            "profilePeriodLabel"
        );

    const salesList =
        document.getElementById(
            "profileSalesList"
        );


    if (salesElement) {
        salesElement.innerHTML =
            `... <span>грн</span>`;
    }

    if (ordersElement) {
        ordersElement.textContent =
            "Завантаження...";
    }


    const data =
        await loadProfileSalesPeriod(
            from,
            to
        );


    if (!data) {
        if (salesElement) {
            salesElement.innerHTML =
                `0 <span>грн</span>`;
        }

        if (ordersElement) {
            ordersElement.textContent =
                "0 замовлень";
        }

        return;
    }


    const totalSales =
        Number(
            data.totalSales || 0
        );

    const orders =
        Number(
            data.orders || 0
        );


    if (salesElement) {
        salesElement.innerHTML =
            `${formatMoney(totalSales)} ` +
            `<span>грн</span>`;
    }

    if (ordersElement) {
        ordersElement.textContent =
            `${orders} замовлень`;
    }

    if (labelElement) {
        labelElement.textContent =
            label;
    }


    const sales =
        Array.isArray(data.sales)
            ? data.sales
            : [];


    if (!salesList) {
        return;
    }


    if (sales.length === 0) {
        salesList.innerHTML = `
            <div class="profile-empty-sales">
                Продажів за цей період немає
            </div>
        `;

        return;
    }


    salesList.innerHTML =
        sales
            .map(sale => {

                let dateText = "";

                if (sale.createdAt) {
                    const date =
                        new Date(
                            sale.createdAt
                        );

                    dateText =
                        date.toLocaleString(
                            "uk-UA",
                            {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit"
                            }
                        );
                }


                return `
                    <div
                        class="profile-sale-item"
                        style="color: #17191c !important;"
                    >

                        <div
                            class="profile-sale-main"
                            style="color: #17191c !important;"
                        >

                            <strong
                                style="
                                    color: #17191c !important;
                                    display: block;
                                "
                            >
                                ${escapeHtml(
                                    sale.shopName ||
                                    "Торгова точка"
                                )}
                            </strong>

                            <small
                                style="
                                    color: #8f949b !important;
                                    display: block;
                                    margin-top: 4px;
                                "
                            >
                                ${escapeHtml(
                                    dateText
                                )}
                            </small>

                        </div>


                        <div
                            class="profile-sale-amount"
                            style="
                                color: #17191c !important;
                                font-weight: 800;
                            "
                        >

                            ${formatMoney(
                                Number(
                                    sale.totalAmount || 0
                                )
                            )}

                            <span
                                style="
                                    color: #8f949b !important;
                                "
                            >
                                грн
                            </span>

                        </div>

                    </div>
                `;
            })
            .join("");
}

function closeProfile() {
    const panel =
        document.getElementById(
            "profilePanel"
        );

    if (!panel) {
        return;
    }

    panel.hidden = true;

    document.body.classList.remove(
        "profile-open"
    );
}

async function loadStockHistory() {
    const container =
        document.getElementById(
            "stockHistoryContainer"
        );

    if (!container) {
        return;
    }

    container.hidden = false;
    container.innerHTML =
        "<p>Загрузка истории...</p>";

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/stocks/history?limit=50`,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Ошибка API: ${response.status}`
            );
        }

        const history =
            await response.json();

        if (!history.length) {
            container.innerHTML =
                "<p>История пока пустая.</p>";

            return;
        }

        container.innerHTML = "";

        history.forEach(item => {
            const product =
                products.find(p =>
                    String(p.article) ===
                    String(item.article)
                );

            const productName =
                product?.name ||
                `Артикул ${item.article}`;

            const unit =
                product?.stockUnit ||
                product?.unit1C ||
                "кг";

            const date =
                new Date(item.createdAt);

            const dateText =
                date.toLocaleString(
                    "ru-RU",
                    {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit"
                    }
                );

            const element =
                document.createElement("div");

            element.className =
                "admin-history-item";

            element.innerHTML = `
                <strong>
                    📦 ${escapeHtml(productName)}
                </strong>

                <div>
                    ${formatStock(item.oldStock)}
                    →
                    ${formatStock(item.newStock)}
                    ${escapeHtml(unit)}
                </div>

                <small>
                    ✏️ ${
                        escapeHtml(
                            item.comment ||
                            "Ручная корректировка"
                        )
                    }
                </small>

                <small>
                    👤 ${
                        escapeHtml(
                            item.changedByName ||
                            "Не указан"
                        )
                    }
                </small>

                <small>
                    🕒 ${escapeHtml(dateText)}
                </small>
            `;

            container.appendChild(
                element
            );
        });
    }
    catch (error) {
        console.error(
            "Ошибка истории остатков:",
            error
        );

        container.innerHTML =
            "<p>Не удалось загрузить историю.</p>";
    }
}

async function openHistory() {
    const selectedShopId =
        document.getElementById(
            "selectedShopId"
        );

    const historyButton =
        document.getElementById(
            "historyButton"
        );

    const historyContainer =
        document.getElementById(
            "historyContainer"
        );

    const savedShopId =
        localStorage.getItem(
            "viar-selected-shop-id"
        );

    const shopId =
        Number(
            selectedShopId?.value ||
            savedShopId ||
            0
        );

    if (!shopId) {
        showToast(
            "Спочатку оберіть торгову точку",
            "error"
        );

        return;
    }

    if (!historyContainer) {
        console.error(
            "historyContainer не найден"
        );

        return;
    }

    historyContainer.hidden = false;

    historyContainer.innerHTML = `
        <div class="history-loading">
            ⏳ Завантаження історії...
        </div>
    `;

    if (historyButton) {
        historyButton.disabled = true;
    }

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/shops/${shopId}/history?days=60`,
            {
                method: "GET",
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Помилка API: ${response.status}`
            );
        }

        const data =
            await response.json();

        console.log(
            "История точки:",
            data
        );

        const orders =
            Array.isArray(data.items)
                ? data.items
                : [];

        renderOrderHistory(
            orders
        );
    }
    catch (error) {
        console.error(
            "Помилка завантаження історії:",
            error
        );

        historyContainer.innerHTML = `
            <div class="history-empty">

                <div class="history-empty-icon">
                    ❌
                </div>

                <strong>
                    Не вдалося завантажити історію
                </strong>

                <span>
                    ${escapeHtml(
                        error?.message ||
                        "Помилка API"
                    )}
                </span>

            </div>
        `;
    }
    finally {
        if (historyButton) {
            historyButton.disabled = false;
        }
    }
}

async function loadPriorityProducts() {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/priority-products?v=${Date.now()}`,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Ошибка загрузки приоритетных товаров: ${response.status}`
            );
        }

        const data = await response.json();

        priorityProducts =
            Array.isArray(data)
                ? data
                : [];

        console.log(
            `🔥 Загружено товаров на продажу: ${priorityProducts.length}`
        );
        renderPriorityProductsButton();
    }
    catch (error) {
    console.error(
        "Ошибка loadPriorityProducts:",
        error
    );

    priorityProducts = [];

    renderPriorityProductsButton();
}
}

function renderOrderHistory(orders) {
    if (!Array.isArray(orders) ||
        orders.length === 0) {
        elements.historyContainer.innerHTML = `
            <div class="history-empty">
                <div class="history-empty-icon">
                    📭
                </div>

                <strong>
                    Історія замовлень відсутня
                </strong>

                <span>
                    За останні 60 днів замовлень немає.
                </span>
            </div>
        `;

        return;
    }

    /*
     * Пока показываем пять последних заказов.
     */
    const latestOrders =
        orders.slice(0, 5);

    elements.historyContainer.innerHTML = `
        <div class="history-header">
            <div>
                <strong>
                    Історія замовлень
                </strong>

                <span>
                    Останні ${latestOrders.length}
                </span>
            </div>

            <button
                type="button"
                class="history-close-button"
                id="closeHistoryButton"
                aria-label="Закрити історію"
            >
                ✕
            </button>
        </div>

        <div class="history-orders-list">
            ${latestOrders
                .map(
                    (order, index) =>
                        createHistoryOrderHtml(
                            order,
                            index
                        )
                )
                .join("")}
        </div>
    `;

    bindHistoryButtons(latestOrders);

    document
        .getElementById("closeHistoryButton")
        ?.addEventListener(
            "click",
            closeOrderHistory
        );
}

async function saveSalesAdjustment() {
    const representativeSelect =
        document.getElementById(
            "adminSalesRepresentative"
        );

    const monthInput =
        document.getElementById(
            "adminSalesMonth"
        );

    const amountInput =
        document.getElementById(
            "adminSalesAdjustment"
        );

    if (
        !representativeSelect ||
        !monthInput ||
        !amountInput
    ) {
        return;
    }

    const telegramId =
        Number(representativeSelect.value);

    const monthValue =
        monthInput.value;

    const amount =
        Number(
            amountInput.value
                .trim()
                .replace(",", ".")
        );

    if (!monthValue) {
        alert("Оберіть місяць");
        return;
    }

    if (
        !Number.isFinite(amount) ||
        amount < 0
    ) {
        alert("Введіть коректну суму");
        return;
    }

    const [year, month] =
        monthValue
            .split("-")
            .map(Number);

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/admin/sales-adjustment`,
            {
                method: "PUT",

                headers: {
                    "Content-Type":
                        "application/json",

                    "X-Telegram-Init-Data":
                        window.Telegram
                            ?.WebApp
                            ?.initData || ""
                },

                body: JSON.stringify({
                    telegramId: telegramId,
                    year: year,
                    month: month,
                    amount: amount,
                    comment:
                        "Продажі до запуску системи"
                })
            }
        );

        let result = null;

        try {
            result =
                await response.json();
        }
        catch {
            result = null;
        }

        if (!response.ok) {
            throw new Error(
                result?.message ||
                `HTTP ${response.status}`
            );
        }

        showToast(
            "Продажі збережено",
            "success"
        );

        triggerHaptic("success");

        console.log(
            "Стартовые продажи сохранены:",
            {
                telegramId,
                year,
                month,
                amount
            }
        );
    }
    catch (error) {
        console.error(
            "Ошибка сохранения продаж:",
            error
        );

        alert(
            "Не вдалося зберегти продажі:\n" +
            (error?.message || error)
        );
    }
}

async function setMyStartingSales() {
    const amountText =
        prompt(
            "Введите сумму продаж до запуска бота:",
            "0"
        );

    if (amountText === null) {
        return;
    }

    const amount =
        Number(
            amountText
                .trim()
                .replace(",", ".")
        );

    if (
        !Number.isFinite(amount) ||
        amount < 0
    ) {
        alert("Некорректная сумма");
        return;
    }

    const now =
        new Date();

    const response = await fetch(
        `${API_BASE_URL}/api/admin/sales-adjustment`,
        {
            method: "PUT",

            headers: {
                "Content-Type":
                    "application/json",

                "X-Telegram-Init-Data":
                    window.Telegram
                        ?.WebApp
                        ?.initData || ""
            },

            body: JSON.stringify({
                telegramId:
                    564525966,

                year:
                    now.getFullYear(),

                month:
                    now.getMonth() + 1,

                amount:
                    amount,

                comment:
                    "Продажи до запуска системы"
            })
        }
    );

    if (!response.ok) {
        alert(
            "Не удалось сохранить сумму"
        );

        return;
    }

    alert(
        "Начальные продажи сохранены"
    );
}

function createHistoryOrderHtml(
    order,
    index
) {
    const items =
        Array.isArray(order.items)
            ? order.items
            : [];

    const dateText =
        formatHistoryDate(order.createdAt);

    const invoiceForm =
        String(order.invoiceForm || "2")
            .replace("Ф", "");

    const itemsHtml =
        items.length > 0
            ? items
                .map((item) => {
                    const quantity =
                        formatHistoryQuantity(
                            item.quantity
                        );

                    return `
                        <div class="history-product-row">
                            <div class="history-product-info">
                                <strong>
                                    ${escapeHtml(
                                        item.productName ||
                                        item.name ||
                                        "Товар"
                                    )}
                                </strong>

                                ${
                                    item.article
                                        ? `
                                        <span>
                                            Артикул:
                                            ${escapeHtml(
                                                item.article
                                            )}
                                        </span>
                                        `
                                        : ""
                                }
                            </div>

                            <div class="history-product-quantity">
                                ${quantity}
                                ${escapeHtml(
                                    item.unit || ""
                                )}
                            </div>
                        </div>
                    `;
                })
                .join("")
            : `
                <div class="history-no-products">
                    У замовленні немає позицій
                </div>
            `;

    return `
        <article class="history-order-card">
            <div class="history-order-top">
                <div class="history-order-date">
                    <span class="history-order-calendar">
                        📅
                    </span>

                    <div>
                        <strong>
                            ${dateText}
                        </strong>

                        <span>
                            Накладна ${invoiceForm}Ф
                        </span>
                    </div>
                </div>

                <span class="history-order-count">
                    ${items.length} поз.
                </span>
            </div>

            <div class="history-order-products">
                ${itemsHtml}
            </div>

            <button
                type="button"
                class="repeat-order-button"
                data-history-order-index="${index}"
                ${items.length === 0 ? "disabled" : ""}
            >
                🔄 Повторити замовлення
            </button>
        </article>
    `;
}

function bindHistoryButtons(orders) {
    document
        .querySelectorAll(
            "[data-history-order-index]"
        )
        .forEach((button) => {
            button.addEventListener(
                "click",
                () => {
                    const index =
                        Number(
                            button.dataset
                                .historyOrderIndex
                        );

                    const order =
                        orders[index];

                    if (!order) {
                        return;
                    }

                    repeatHistoryOrder(order);
                }
            );
        });
}

function repeatHistoryOrder(historyOrder) {
    const historyItems =
        Array.isArray(historyOrder.items)
            ? historyOrder.items
            : [];

    if (historyItems.length === 0) {
        showToast(
            "У цьому замовленні немає товарів",
            "error"
        );

        return;
    }

    let addedCount = 0;
    let unavailableCount = 0;

    historyItems.forEach(
        (historyItem) => {
            const product =
                findProductForHistoryItem(
                    historyItem
                );

            /*
             * Товара уже нет в актуальном
             * списке products.
             */
            if (!product) {
                unavailableCount++;
                return;
            }

            const quantity =
                Number(historyItem.quantity);

            if (!Number.isFinite(quantity) ||
                quantity <= 0) {
                return;
            }

            const unit =
                historyItem.unit ||
                product.unit ||
                "кг";

            const existingItem =
                state.orderCart.find(
                    (cartItem) =>
                        Number(cartItem.productId) ===
                            Number(product.id) &&
                        cartItem.unit === unit
                );

            if (existingItem) {
    if (!existingItem.cartKey) {
        existingItem.cartKey =
            createCartKey();
    }

    existingItem.price = Number(
        product.price ??
        product.Price ??
        existingItem.price ??
        0
    );

    existingItem.approximateWeightPerPiece =
        Number(
            product.approximateWeightPerPiece ??
            product.ApproximateWeightPerPiece ??
            existingItem.approximateWeightPerPiece ??
            0
        );

    existingItem.canOrderByPiece = Boolean(
        product.canOrderByPiece ??
        product.CanOrderByPiece ??
        existingItem.canOrderByPiece ??
        false
    );

    existingItem.quantity =
        roundCartQuantity(
            Number(existingItem.quantity) +
            quantity
        );
}
            else {
    state.orderCart.push({
        cartKey: createCartKey(),

        productId: product.id,

        article:
            product.article ||
            historyItem.article ||
            "",

        name:
            product.name ||
            historyItem.productName ||
            historyItem.name ||
            "Товар",

        price: Number(
            product.price ??
            product.Price ??
            historyItem.price ??
            0
        ),

        approximateWeightPerPiece: Number(
            product.approximateWeightPerPiece ??
            product.ApproximateWeightPerPiece ??
            historyItem.approximateWeightPerPiece ??
            0
        ),

        canOrderByPiece: Boolean(
            product.canOrderByPiece ??
            product.CanOrderByPiece ??
            false
        ),

        unit,

        quantity:
            roundCartQuantity(quantity)
    });
}

            addedCount++;
        }
    );

    saveCart();
    renderCart();
    renderProducts();
    renderDrawerCart();

    if (addedCount === 0) {
        showToast(
            "Товари з цього замовлення не знайдені",
            "error"
        );

        return;
    }

    closeOrderHistory();

    let message =
        `Додано позицій: ${addedCount}`;

    if (unavailableCount > 0) {
        message +=
            `. Не знайдено: ${unavailableCount}`;
    }

    showToast(
        message,
        "success"
    );

    triggerHaptic("success");
}

function findProductForHistoryItem(
    historyItem
) {
    const historyProductId =
        Number(historyItem.productId);

    if (historyProductId) {
        const byId =
            products.find(
                (product) =>
                    Number(product.id) ===
                    historyProductId
            );

        if (byId) {
            return byId;
        }
    }

    const article =
        String(historyItem.article || "")
            .trim();

    if (article) {
        const byArticle =
            products.find(
                (product) =>
                    String(
                        product.article || ""
                    ).trim() === article
            );

        if (byArticle) {
            return byArticle;
        }
    }

    return null;
}

function formatHistoryDate(value) {
    if (!value) {
        return "Дата не вказана";
    }

    const date =
        new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleDateString(
        "uk-UA",
        {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        }
    );
}

function formatHistoryQuantity(value) {
    const number =
        Number(value);

    if (!Number.isFinite(number)) {
        return "0";
    }

    return number.toLocaleString(
        "uk-UA",
        {
            minimumFractionDigits: 0,
            maximumFractionDigits: 3
        }
    );
}

function roundCartQuantity(value) {
    return Math.round(
        (Number(value) +
            Number.EPSILON) *
        1000
    ) / 1000;
}

function closeOrderHistory() {
    elements.historyContainer.hidden = true;
    elements.historyContainer.innerHTML = "";
}

function setInvoiceForm(form) {
    if (form !== "1" && form !== "2") {
        return;
    }

    state.invoiceForm = form;
    try {
        localStorage.setItem("viar_invoice_form_preference_v1", form);
    } catch (error) {
        console.warn("Не вдалося зберегти форму накладної", error);
    }

    document
        .querySelectorAll(".invoice-form-button")
        .forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.invoiceForm === form
            );
        });
}

function hideProductSearch() {
    if (!elements.productSearch) return;

    // Если поле не активно — ничего не делаем
    if (document.activeElement !== elements.productSearch) {
        return;
    }

    // Закрываем клавиатуру
    elements.productSearch.blur();

    // Очищаем только текст в поле
    elements.productSearch.value = "";

    // ВАЖНО:
    // state.productSearchQuery НЕ очищаем,
    // поэтому найденные товары остаются на экране.
}
  

function closeProductModal() {
    if (!elements.productModal) {
        return;
    }

    elements.productModal.classList.remove("show");
    document.body.style.overflow = "";

    if (elements.productModalImage) {
        elements.productModalImage.removeAttribute("src");
        elements.productModalImage.style.display = "none";
    }

    if (elements.productImageLoading) {
        elements.productImageLoading.style.display = "flex";
        elements.productImageLoading.textContent =
            "Загрузка фото...";
    }
}

async function sendOrder() {
    if (viarOrderSending) return;
    const selectedShopIdElement =
    document.getElementById("selectedShopId");

const shopSearch =
    document.getElementById("shopSearch");

const savedShopId =
    localStorage.getItem(
        "viar-selected-shop-id"
    );

const selectedShopId =
    Number(
        selectedShopIdElement?.value ||
        savedShopId ||
        0
    );
    const selectedShop =
        shops.find(
            (shop) =>
                Number(shop.id) ===
                selectedShopId
        );

    if (!selectedShop) {
        showToast(
            "Выберите торговую точку",
            "error"
        );

        if (shopSearch) {
            shopSearch.style.display = "";
            shopSearch.focus();
        }

        triggerHaptic("error");

        return;
    }

    if (state.returnCart.some(item => !validReturnReason(item.returnReason))) {
        // Keep both baskets intact and navigate directly to the required fields.
        document.querySelector('.drawer-mode-button[data-drawer-mode="return"]')?.click();
        state.drawerMode = "return";
        state.activeMode = "return";
        openCartDrawer();
        const missing = elements.drawerCartList?.querySelector(".return-reason-missing");
        missing?.scrollIntoView({ block: "nearest" });
        showToast("Оберіть причину для кожної позиції повернення", "error");
        triggerHaptic("error");
        return;
    }

    renderDrawerCart();

    const orderIsEmpty =
        state.orderCart.length === 0;

    const returnIsEmpty =
        state.returnCart.length === 0;

    if (
        orderIsEmpty &&
        returnIsEmpty
    ) {
        showToast(
            "Добавьте заказ или возврат",
            "error"
        );

        triggerHaptic("error");

        return;
    }

    const telegramUser =
        window.Telegram
            ?.WebApp
            ?.initDataUnsafe
            ?.user;

    const mapCartItem = (item) => {
        const product =
            products.find(
                product =>
                    Number(product.id) ===
                    Number(item.productId)
            );

        const orderName =
            product?.orderName?.trim() ||
            item.orderName?.trim() ||
            item.name;

        return {
            productId:
                item.productId,

            article:
                item.article ||
                product?.article ||
                "",

            name:
                orderName,

            unit:
                item.unit,

            quantity:
                item.quantity
        };
    };

    const order = {
        orderId:
            createOrderId(),

        shop: {
            id:
                selectedShop.id,

            name:
                getShopDisplayName(
                    selectedShop
                ),

            district:
                selectedShop.district,

            address:
                selectedShop.address
        },

        invoiceForm:
            state.invoiceForm,

        salesRepresentative: {
            telegramId:
                telegramUser?.id ?? null,

            username:
                telegramUser?.username ?? null,

            firstName:
                telegramUser?.first_name ??
                "Не указан",

            lastName:
                telegramUser?.last_name ?? ""
        },

        orderItems:
            state.orderCart.map(
                mapCartItem
            ),

        returnItems:
            state.returnCart.map(item => ({
                ...mapCartItem(item),
                returnReason: item.returnReason
            })),

        comment:
            document
                .getElementById(
                    "drawerOrderComment"
                )
                ?.value
                ?.trim() || "",

        createdAt:
            new Date().toISOString()
    };

    // Persist the identity of each unconfirmed basket, for orders AND returns.
    // The old return-only key is read for compatibility with a pending v18.3.1 return.
    const retryKey = "viar-order-submit-v1833-" + (telegramUser?.id ?? "unknown");
    const { orderId: ignoredId, createdAt: ignoredDate, ...draft } = order;
    const lineKey = item => JSON.stringify([String(item.article || "#"+item.productId), item.unit, Number(item.quantity), item.returnReason || ""]);
    const fingerprint = JSON.stringify([order.shop.id,order.invoiceForm,order.comment,
        order.orderItems.map(lineKey).sort(),order.returnItems.map(lineKey).sort()]);
    let saved = pendingOrderSubmissions;
    try { saved = {...saved,...(JSON.parse(localStorage.getItem(retryKey)) || {})}; } catch {}
    let previous = saved[fingerprint];
    if (!previous && order.returnItems.length) {
        try {
            const legacy=JSON.parse(localStorage.getItem("viar-return-submit-v1831"));
            if(legacy?.fingerprint===JSON.stringify(draft)) previous=legacy;
        } catch {}
    }
    if (previous?.orderId) order.orderId = previous.orderId;
    const json =
        JSON.stringify(order);

    console.log(
        "Отправляем:",
        order
    );

    const tg =
        window.Telegram?.WebApp;

    const openedOutsideTelegram =
        !tg ||
        tg.platform === "unknown";

    if (openedOutsideTelegram) {
        showOrderForBrowserTesting(
            json
        );

        return;
    }

    viarOrderSending = true;
    if (elements.drawerSendButton) elements.drawerSendButton.disabled=true;
    if (elements.sendOrderButton) elements.sendOrderButton.disabled=true;
    const sendingOverlay=document.createElement("div");
    sendingOverlay.className="viar-order-sending";
    sendingOverlay.setAttribute("role","status");
    sendingOverlay.textContent="Надсилання замовлення… Зачекайте.";
    document.body.append(sendingOverlay);
    const controller=new AbortController();
    let timeout;
    try {
        // Refresh if the cached physical checks are stale. A failed control read does not block a sale.
        await window.viarExpiryRefreshForOrder?.(order);
        if (window.viarExpiryConfirmOrder && !window.viarExpiryConfirmOrder(order)) return;
        closeCartDrawer();
        pendingOrderSubmissions = {...saved,[fingerprint]:{orderId:order.orderId}};
        try {
            localStorage.setItem(retryKey, JSON.stringify(pendingOrderSubmissions));
            localStorage.setItem("viar-order-comment-v1833-"+(telegramUser?.id??"unknown"),order.comment);
        } catch {}
        timeout=setTimeout(()=>controller.abort(),35000);
        const response =
            await fetch(
                `${API_BASE_URL}/api/orders`,
                {
                    method: "POST", signal:controller.signal,

                    headers: {
                        "Content-Type":
                            "application/json",

                        "X-Telegram-Init-Data":
                            tg.initData || ""
                    },

                    body:
                        json
                }
            );

        let result = null;

        try {
            result =
                await response.json();
        }
        catch {
            result = null;
        }

        if (!response.ok || result?.success !== true) {
            throw new Error(
                result?.message ||
                `Ошибка API: ${response.status}`
            );
        }

        console.log(
            "Заказ успешно отправлен:",
            result
        );

        state.orderCart = [];
        state.returnCart = [];
        const cleared=saveCart();
        if(cleared) {
            delete pendingOrderSubmissions[fingerprint];
            try {
                localStorage.setItem(retryKey,JSON.stringify(pendingOrderSubmissions));
                localStorage.removeItem("viar-order-comment-v1833-"+(telegramUser?.id??"unknown"));
                if(order.returnItems.length) localStorage.removeItem("viar-return-submit-v1831");
            } catch {}
        }

        const drawerComment =
            document.getElementById(
                "drawerOrderComment"
            );

        if (drawerComment) {
            drawerComment.value = "";
        }

        renderCart();
        renderProducts();

        showToast(
            result.duplicate ? "Замовлення вже було надіслано. Повтор не створено." : "Заказ отправлен",
            "success"
        );

        triggerHaptic(
            "success"
        );
    }
    catch (error) {
        console.error(
            "Ошибка отправки заказа:",
            error
        );

        alert(
            "Немає підтвердження надсилання. Кошик збережено.\n№ "+order.orderId+"\n\n"+
            (error?.name==="AbortError"?"Час очікування вичерпано. Повторіть з цього самого кошика.":(error?.message||error))
        );

        showToast(
            "Не удалось отправить",
            "error"
        );

        triggerHaptic(
            "error"
        );
    } finally {
        clearTimeout(timeout);
        sendingOverlay.remove();
        viarOrderSending = false;
        renderDrawerCart();
        updateSummary();
    }
}

function showOrderForBrowserTesting(json) {
    const formattedJson = JSON.stringify(
        JSON.parse(json),
        null,
        2
    );

    console.log(formattedJson);

    alert(
        "Mini App открыт вне Telegram.\n\n" +
        "Заказ сформирован правильно.\n" +
        "Откройте консоль браузера, чтобы увидеть JSON."
    );

    showToast("Тестовый заказ сформирован", "success");
}

function saveCart() {
    try {
        const cartData = {
            orderCart: state.orderCart,
            returnCart: state.returnCart
        };

        localStorage.setItem(
            "viar-mini-app-carts-v2",
            JSON.stringify(cartData)
        );
        return true;
    } catch (error) {
        console.warn(
            "Не удалось сохранить корзины:",
            error
        );
        return false;
    }
}

function setActiveOperation(operation) {
    if (
        operation !== "order" &&
        operation !== "return"
    ) {
        return;
    }

    state.activeMode = operation;

    document
        .querySelectorAll(".operation-button")
        .forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.operation === operation
            );
        });

    renderProducts();
    renderCart();
}

function createCartKey() {
    if (
        window.crypto &&
        typeof window.crypto.randomUUID === "function"
    ) {
        return window.crypto.randomUUID();
    }

    return (
        Date.now().toString(36) +
        "-" +
        Math.random().toString(36).slice(2)
    );
}

function loadCart() {
    try {
        const savedData =
            localStorage.getItem(
                "viar-mini-app-carts-v2"
            );

        if (!savedData) {
            state.orderCart = [];
            state.returnCart = [];
            return;
        }

        const parsedData =
            JSON.parse(savedData);

        const savedOrderCart =
            Array.isArray(parsedData.orderCart)
                ? parsedData.orderCart
                : [];

        const savedReturnCart =
            Array.isArray(parsedData.returnCart)
                ? parsedData.returnCart
                : [];

        /*
         * Добавляем cartKey старым позициям,
         * у которых его ещё нет.
         */
        state.orderCart =
            savedOrderCart.map((item) => ({
                ...item,
                cartKey:
                    item.cartKey ||
                    createCartKey()
            }));

        state.returnCart =
            savedReturnCart.map((item) => ({
                ...item,
                cartKey:
                    item.cartKey ||
                    createCartKey()
            }));

        /*
         * Сохраняем уже исправленную корзину.
         */
        saveCart();
    } catch (error) {
        console.warn(
            "Не удалось загрузить корзины:",
            error
        );

        state.orderCart = [];
        state.returnCart = [];
    }


}

function createOrderId() {
    const datePart = new Date()
        .toISOString()
        .replace(/\D/g, "")
        .slice(0, 14);

    const randomPart = Math.floor(
        1000 + Math.random() * 9000
    );

    return `ORDER-${datePart}-${randomPart}`;
}

function normalizeText(value) {
    return String(value ?? "")
        .toLowerCase()
        .trim()
        .replaceAll("ё", "е")
        .replaceAll("і", "и")
        .replaceAll("ї", "и")
        .replaceAll("є", "е")
        .replaceAll("ґ", "г")
        .replaceAll("’", "")
        .replaceAll("'", "")
        .replaceAll("`", "")
        .replace(/\s+/g, " ");
}

function parseQuantity(value) {
    const normalizedValue = String(value)
        .replace(",", ".")
        .trim();

    const result = Number.parseFloat(normalizedValue);

    return Number.isFinite(result) ? result : 0;
}

function roundQuantity(value) {
    return Math.round(
        (Number(value) + Number.EPSILON) * 1000
    ) / 1000;
}

function formatQuantity(value) {
    return new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: 3
    }).format(value);
}

function formatInputQuantity(value, step) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return step === 1 ? "1" : String(step);
    }

    if (step === 1) {
        return String(Math.round(number));
    }

    if (step === 0.001) {
        return number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    }

    return number.toFixed(1);
}

function getDecimalsCount(value) {
    const valueString = String(value);

    if (!valueString.includes(".")) {
        return 0;
    }

    return valueString.split(".")[1].length;
}

function triggerHaptic(type) {
    if (!telegram?.HapticFeedback) {
        return;
    }

    if (type === "success" || type === "error" || type === "warning") {
        telegram.HapticFeedback.notificationOccurred(type);
        return;
    }

    telegram.HapticFeedback.impactOccurred("light");
}

let toastTimer;

function showToast(message, type = "") {
    clearTimeout(toastTimer);

    elements.toast.textContent = message;
    elements.toast.className = "toast";

    if (type) {
        elements.toast.classList.add(type);
    }

    elements.toast.classList.add("show");

    toastTimer = setTimeout(() => {
        elements.toast.classList.remove("show");
    }, 2200);
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function openProductModal(product) {
    if (!elements.productModal) {
        return;
    }

    elements.productModalName.textContent =
        product.name || "Без названия";

    elements.productModalArticle.textContent =
        product.article || "Не указан";

    elements.productModalPrice.textContent =
        Number(product.price) > 0
            ? `${formatMoney(product.price)} грн/кг`
            : "Не указана";

    elements.productModalWeight.textContent =
        Number(product.approximateWeightPerPiece) > 0
            ? `${formatQuantity(
                product.approximateWeightPerPiece
            )} кг`
            : "Не указан";

    elements.productModalAvailability.textContent =
    product.isAvailable
        ? `🟢 В наличии · Остаток: ${formatStock(product.stock)} кг`
        : "🔴 Нет в наличии";

    elements.productModalImage.removeAttribute("src");
    elements.productModalImage.style.display = "none";
    elements.productImageLoading.style.display = "flex";
    elements.productImageLoading.textContent =
        "Загрузка фото...";

    if (product.imageUrl) {
        elements.productModalImage.onload = () => {
            elements.productImageLoading.style.display =
                "none";

            elements.productModalImage.style.display =
                "block";
        };

        elements.productModalImage.onerror = () => {
            elements.productModalImage.style.display =
                "none";

            elements.productImageLoading.style.display =
                "flex";

            elements.productImageLoading.textContent =
                "Фото не найдено";
        };

        /*
         * Фото начинает загружаться только сейчас,
         * после нажатия кнопки информации.
         */
        elements.productModalImage.src =
            `${product.imageUrl}?v=1`;
    } else {
        elements.productImageLoading.textContent =
            "Фото отсутствует";
    }

    elements.productModal.classList.add("show");
    document.body.style.overflow = "hidden";
}

function formatStock(value) {
    const stock = Number(value);

    if (!Number.isFinite(stock)) {
        return "0";
    }

    return stock.toLocaleString("uk-UA", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3
    });
}


// === Route visits: server stores timestamps and status ===
let routeSaving = false;
let routeSearchQuery = "";
let routeStatusFilter = "all";
let routeCompletedLast = true;

function initializeRouteUi() {
    const button = document.getElementById("myRouteButton");
    const panel = document.getElementById("myRoutePanel");
    if (!button || !panel) return;
    button.addEventListener("click", async () => {
        const opening = panel.hidden;
        panel.hidden = !opening;
        button.setAttribute("aria-expanded", String(opening));
        if (opening) await loadTodayRoute();
    });
}

async function markRouteVisit(shopId, action, reason = null) {
    if (routeSaving) return;
    routeSaving = true;
    const panel = document.getElementById("myRoutePanel");
    if (panel) panel.classList.add("route-saving");
    try {
        const initData = window.Telegram?.WebApp?.initData || "";
        if (!initData) throw new Error("Відкрийте застосунок через Telegram");
        const response = await fetch(`${API_BASE_URL}/api/routes/mark`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Telegram-Init-Data": initData
            },
            body: JSON.stringify({ shopId, action, reason })
        });
        if (!response.ok) {
            let message = `Помилка сервера: ${response.status}`;
            try {
                const body = await response.json();
                message = body.message || message;
            } catch (_) {}
            throw new Error(message);
        }
        showToast("Відвідування збережено", "success");
        await loadTodayRoute();
    } catch (error) {
        console.error("markRouteVisit:", error);
        showToast(error.message || "Не вдалося зберегти", "error");
    } finally {
        routeSaving = false;
        if (panel) panel.classList.remove("route-saving");
    }
}

async function loadTodayRoute() {
    const panel = document.getElementById("myRoutePanel");
    if (!panel) return;
    panel.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Завантаження маршруту...";
    panel.appendChild(loading);
    try {
        const initData = window.Telegram?.WebApp?.initData || "";
        if (!initData) throw new Error("Відкрийте застосунок через Telegram");
        const response = await fetch(`${API_BASE_URL}/api/routes/today`, {
            headers: { "X-Telegram-Init-Data": initData },
            cache: "no-store"
        });
        if (!response.ok) throw new Error(`Помилка сервера: ${response.status}`);
        const route = await response.json();
        const items = Array.isArray(route.items) ? route.items : [];
        panel.replaceChildren();
        const summary = document.createElement("p");
        summary.className = "route-summary";
        summary.textContent = `Маршрут на ${route.date || "сьогодні"} · Точок: ${items.length}`;
        panel.appendChild(summary);
        if (items.length) {
            const completed = items.filter(item => isRouteCompleted(item.status)).length;
            const percent = Math.round(completed / items.length * 100);
            const progress = document.createElement("div");
            progress.className = "route-progress";
            const progressLabel = document.createElement("div");
            progressLabel.className = "route-progress-label";
            progressLabel.textContent = `Опрацьовано: ${completed} із ${items.length} (${percent}%)`;
            const progressTrack = document.createElement("div");
            progressTrack.className = "route-progress-track";
            progressTrack.setAttribute("role", "progressbar");
            progressTrack.setAttribute("aria-valuemin", "0");
            progressTrack.setAttribute("aria-valuemax", String(items.length));
            progressTrack.setAttribute("aria-valuenow", String(completed));
            const progressFill = document.createElement("div");
            progressFill.className = "route-progress-fill";
            progressFill.style.width = `${percent}%`;
            progressTrack.appendChild(progressFill);
            progress.append(progressLabel, progressTrack);
            panel.appendChild(progress);
            const search = document.createElement("input");
            search.type = "search";
            search.className = "route-search-input";
            search.placeholder = "🔎 Пошук магазину або адреси...";
            search.autocomplete = "off";
            search.setAttribute("aria-label", "Пошук точки маршруту");
            search.value = routeSearchQuery;
            panel.appendChild(search);

            const searchCount = document.createElement("div");
            searchCount.className = "route-search-count";
            panel.appendChild(searchCount);

            const filterBar = document.createElement("div");
            filterBar.className = "route-filter-bar";
            filterBar.setAttribute("role", "group");
            filterBar.setAttribute("aria-label", "Фільтр маршруту");
            const filters = [
                ["all", "Усі"],
                ["pending", "Не відвідано"],
                ["ordered", "Із замовленням"],
                ["no_order", "Без замовлення"]
            ];
            for (const [key, label] of filters) {
                const filterButton = document.createElement("button");
                filterButton.type = "button";
                filterButton.className = "route-filter-button";
                filterButton.dataset.filter = key;
                filterButton.textContent = label;
                filterButton.addEventListener("click", () => {
                    routeStatusFilter = key;
                    updateRouteFilterButtons(panel);
                    filterRouteCards(panel);
                });
                filterBar.appendChild(filterButton);
            }
            panel.appendChild(filterBar);
            const sortLabel = document.createElement("label");
            sortLabel.className = "route-sort-label";
            const sortCheckbox = document.createElement("input");
            sortCheckbox.type = "checkbox";
            sortCheckbox.checked = routeCompletedLast;
            sortCheckbox.addEventListener("change", () => {
                routeCompletedLast = sortCheckbox.checked;
                sortRouteCards(panel);
            });
            sortLabel.append(sortCheckbox, document.createTextNode(" Виконані точки вниз"));
            panel.appendChild(sortLabel);
            updateRouteFilterButtons(panel);

            search.addEventListener("input", () => {
                routeSearchQuery = search.value;
                filterRouteCards(panel);
            });
        }
        if (!items.length) {
            const empty = document.createElement("p");
            empty.textContent = "На сьогодні торгових точок немає";
            panel.appendChild(empty);
            return;
        }
        const statusNames = {
            pending: "Не відвідано", started: "На точці",
            order_later: "Замовлення пізніше", no_order: "Без замовлення",
            closed: "Зачинено", ordered: "Замовлення оформлено"
        };
        const reasons = [
            ["", "Оберіть причину"],
            ["Все є", "Все є"],
            ["Немає грошей", "Немає грошей"],
            ["Немає власника", "Немає власника"],
            ["Працюють з конкурентом", "Працюють з конкурентом"],
            ["Дорого", "Дорого"],
            ["Зачинено", "Зачинено"],
            ["Інше", "Інше"]
        ];
        for (const [routeIndex, item] of items.entries()) {
            const card = document.createElement("div");
            card.className = "route-shop-card";
            card.dataset.status = String(item.status || "pending").toLowerCase();
            card.dataset.routeIndex = String(routeIndex);
            card.dataset.shopId = String(item.shopId);
            card.dataset.search = normalizeRouteSearch([
                item.name, item.address, item.shopId
            ].join(" "));
            const heading = document.createElement("div");
            heading.className = "route-shop-heading";
            const pin = document.createElement("span");
            pin.className = "route-status-pin";
            pin.setAttribute("aria-hidden", "true");
            const pinColors = {
                ordered: "green", no_order: "red", closed: "red",
                order_later: "yellow", started: "blue", pending: "gray"
            };
            pin.classList.add(`route-pin-${pinColors[item.status] || "gray"}`);
            pin.textContent = "●";
            const headingText = document.createElement("div");
            headingText.className = "route-heading-text";
            heading.append(pin, headingText);
            const title = document.createElement("strong");
            title.textContent = item.name || `Магазин ${item.shopId}`;
            const address = document.createElement("div");
            address.className = "route-shop-address";
            address.textContent = item.address || "Адреса не вказана";
            const status = document.createElement("div");
            status.className = "route-shop-status";
            status.textContent = statusNames[item.status] || item.status || "Не відвідано";
            headingText.append(title, address, status);
            card.append(heading);
            if (item.reason) {
                const reasonText = document.createElement("div");
                reasonText.className = "route-shop-address";
                reasonText.textContent = `Причина: ${item.reason}`;
                card.appendChild(reasonText);
            }
            if (item.status === "pending") {
                const checkIn = document.createElement("button");
                checkIn.type = "button";
                checkIn.className = "route-action-button";
                checkIn.textContent = "📍 Я на точці";
                checkIn.addEventListener("click", () => markRouteVisit(item.shopId, "checkin"));
                card.appendChild(checkIn);
            }
            if (item.status === "started") {
                const later = document.createElement("button");
                later.type = "button";
                later.className = "route-action-button route-secondary-button";
                later.textContent = "🕒 Замовлення пізніше";
                later.addEventListener("click", () => markRouteVisit(item.shopId, "order_later"));
                card.appendChild(later);

                const reasonSelect = document.createElement("select");
                reasonSelect.className = "route-reason-select";
                for (const [value, label] of reasons) {
                    const option = document.createElement("option");
                    option.value = value;
                    option.textContent = label;
                    reasonSelect.appendChild(option);
                }
                card.appendChild(reasonSelect);
                const otherInput = document.createElement("input");
                otherInput.type = "text";
                otherInput.className = "route-reason-select";
                otherInput.placeholder = "Вкажіть причину";
                otherInput.maxLength = 500;
                otherInput.hidden = true;
                card.appendChild(otherInput);
                reasonSelect.addEventListener("change", () => {
                    otherInput.hidden = reasonSelect.value !== "Інше";
                });
                const noOrder = document.createElement("button");
                noOrder.type = "button";
                noOrder.className = "route-action-button route-secondary-button";
                noOrder.textContent = "❌ Без замовлення";
                noOrder.addEventListener("click", () => {
                    const selected = reasonSelect.value;
                    const reason = selected === "Інше" ? otherInput.value.trim() : selected;
                    if (!reason) {
                        showToast("Оберіть або вкажіть причину", "error");
                        return;
                    }
                    const action = selected === "Зачинено" ? "closed" : "no_order";
                    markRouteVisit(item.shopId, action, reason);
                });
                card.appendChild(noOrder);
            }
            const select = document.createElement("button");
            select.type = "button";
            select.className = "route-select-button";
            select.textContent = "📦 Обрати для замовлення";
            select.addEventListener("click", () => {
                const shop = shops.find(s => Number(s.id) === Number(item.shopId));
                if (!shop) {
                    showToast("Точку не знайдено в довіднику", "error");
                    return;
                }
                selectShop(shop);
                panel.hidden = true;
                document.getElementById("myRouteButton")?.setAttribute("aria-expanded", "false");
                document.querySelector(".order-setup-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
            card.appendChild(select);
            panel.appendChild(card);
        }
        sortRouteCards(panel);
        filterRouteCards(panel);
        window.viarExpiryRouteBadges?.(panel);
    } catch (error) {
        panel.replaceChildren();
        const message = document.createElement("p");
        message.textContent = error.message || "Не вдалося завантажити маршрут";
        panel.appendChild(message);
        console.error("loadTodayRoute:", error);
    }
}


function normalizeRouteSearch(value) {
    return String(value || "")
        .toLocaleLowerCase("uk-UA")
        .replaceAll("ё", "е")
        .replaceAll("ґ", "г")
        .trim();
}

function isRouteCompleted(status) {
    return ["ordered", "no_order", "closed"].includes(String(status || "").toLowerCase());
}

function updateRouteFilterButtons(panel) {
    for (const button of panel.querySelectorAll(".route-filter-button")) {
        const active = button.dataset.filter === routeStatusFilter;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    }
}

function sortRouteCards(panel) {
    const cards = [...panel.querySelectorAll(".route-shop-card")];
    cards.sort((a, b) => {
        if (routeCompletedLast) {
            const completedDifference =
                Number(isRouteCompleted(a.dataset.status)) -
                Number(isRouteCompleted(b.dataset.status));
            if (completedDifference !== 0) return completedDifference;
        }
        return Number(a.dataset.routeIndex) - Number(b.dataset.routeIndex);
    });
    for (const card of cards) panel.appendChild(card);
}

function filterRouteCards(panel) {
    const query = normalizeRouteSearch(routeSearchQuery);
    const cards = panel.querySelectorAll(".route-shop-card");
    let visible = 0;
    for (const card of cards) {
        const status = card.dataset.status;
        const matchesStatus = routeStatusFilter === "all" ||
            (routeStatusFilter === "pending" && !isRouteCompleted(status)) ||
            (routeStatusFilter === "ordered" && status === "ordered") ||
            (routeStatusFilter === "no_order" && (status === "no_order" || status === "closed"));
        const matches = matchesStatus && (!query || card.dataset.search.includes(query));
        card.hidden = !matches;
        if (matches) visible++;
    }
    const count = panel.querySelector(".route-search-count");
    if (count) {
        count.textContent = `Показано: ${visible} із ${cards.length}`;
    }
}


let adminRouteCurrentItems = [];
let adminRouteSortMode = "route";
let adminRouteStatusFilter = "all";

function adminRouteSortedItems() {
    const items = adminRouteCurrentItems.map((item, index) => ({ item, index }));
    const isVisited = item => ["ordered", "order_later", "no_order", "closed"].includes(String(item.status || "").toLowerCase());
    const time = item => item.checkInUtc ? new Date(item.checkInUtc).getTime() || 0 : 0;
    const statusOrder = { ordered: 0, order_later: 1, no_order: 2, closed: 3, pending: 4 };
    items.sort((a, b) => {
        const x = a.item, y = b.item;
        let diff = 0;
        switch (adminRouteSortMode) {
            case "visited-first": diff = Number(isVisited(y)) - Number(isVisited(x)); break;
            case "unvisited-first": diff = Number(isVisited(x)) - Number(isVisited(y)); break;
            case "status": diff = (statusOrder[x.status] ?? 5) - (statusOrder[y.status] ?? 5); break;
            case "checkin-asc": diff = (time(x) || Infinity) - (time(y) || Infinity); break;
            case "checkin-desc": diff = time(y) - time(x); break;
            case "name": diff = String(x.name || "").localeCompare(String(y.name || ""), "uk"); break;
        }
        return diff || a.index - b.index;
    });
    return items.map(x => x.item);
}

function adminRouteFilteredItems() {
    const items = adminRouteSortedItems();
    if (adminRouteStatusFilter === "all") return items;
    if (adminRouteStatusFilter === "unvisited") return items.filter(item => !item.checkInUtc && ["pending", ""].includes(String(item.status || "").toLowerCase()));
    if (adminRouteStatusFilter === "visited") return items.filter(item => Boolean(item.checkInUtc) || ["ordered", "order_later", "no_order", "closed"].includes(String(item.status || "").toLowerCase()));
    return items.filter(item => String(item.status || "").toLowerCase() === adminRouteStatusFilter);
}

function adminRouteCardsHtml(items) {
    return items.map(item => `
            <article class="admin-route-shop">
                <strong>${escapeHtml(item.name || `Точка №${item.shopId}`)}</strong>
                <div class="admin-route-muted">${escapeHtml(item.address || "")}</div>
                <div class="admin-route-status">${adminRouteStatus(item.status)}</div>
                ${item.checkInUtc ? `<div class="admin-route-muted">📍 Відмітка: ${escapeHtml(adminRouteFormatTime(item.checkInUtc))}</div>` : '<div class="admin-route-muted">📍 Відмітки немає</div>'}
                ${item.resultUtc ? `<div class="admin-route-muted">Результат: ${escapeHtml(adminRouteFormatTime(item.resultUtc))}</div>` : ""}
                ${item.reason ? `<div class="admin-route-muted">Причина: ${escapeHtml(item.reason)}</div>` : ""}
                ${item.orderId ? `<div class="admin-route-muted">Замовлення: ${escapeHtml(item.orderId)}</div>` : ""}
            </article>`).join("");

}

function adminRouteTimelineHtml() {
    const entries = adminRouteCurrentItems
        .map((item, index) => ({ item, index, timestamp: Date.parse(item.checkInUtc || "") }))
        .filter(entry => Number.isFinite(entry.timestamp))
        .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
    const missing = adminRouteCurrentItems.length - entries.length;
    if (!entries.length) return '<p class="admin-route-empty">Немає точок із зафіксованим часом відмітки.</p>';
    return `<div class="admin-route-timeline-list">${entries.map((entry, index) => {
        const item = entry.item;
        const prev = index ? entries[index - 1] : null;
        const gap = prev ? Math.round((entry.timestamp - prev.timestamp) / 60000) : null;
        const gapText = gap === null ? "" : gap >= 60
            ? `${Math.floor(gap / 60)} год ${gap % 60} хв`
            : `${gap} хв`;
        const stamp = new Date(entry.timestamp).toLocaleTimeString("uk-UA", {hour:"2-digit",minute:"2-digit"});
        return `<div class="admin-route-timeline-entry">
            ${gap !== null ? `<div class="admin-route-timeline-gap">↕ ${gapText} між відмітками</div>` : ""}
            <div class="admin-route-timeline-point">
                <div class="admin-route-timeline-time">${escapeHtml(stamp)}</div>
                <div class="admin-route-timeline-dot"></div>
                <div class="admin-route-timeline-content">
                    <strong>${escapeHtml(item.name || `Точка №${item.shopId}`)}</strong>
                    <div class="admin-route-muted">${escapeHtml(item.address || "")}</div>
                    <div class="admin-route-status">${adminRouteStatus(item.status)}</div>
                    ${item.resultUtc ? `<div class="admin-route-muted">Результат: ${escapeHtml(adminRouteFormatTime(item.resultUtc))}</div>` : ""}
                    ${item.reason ? `<div class="admin-route-muted">Причина: ${escapeHtml(item.reason)}</div>` : ""}
                    ${item.orderId ? `<div class="admin-route-muted">Замовлення: ${escapeHtml(item.orderId)}</div>` : ""}
                </div>
            </div>
        </div>`;
    }).join("")}</div>${missing ? `<p class="admin-route-timeline-note">Без часу відмітки: ${missing} точок. Їх можна переглянути у списку точок.</p>` : ""}`;
}

let adminRouteViewMode = "list";

function renderAdminRouteView(container) {
    const list = container.querySelector("#adminRouteListView");
    const timeline = container.querySelector("#adminRouteTimelineView");
    const controls = container.querySelector("#adminRouteListControls");
    if (list) list.hidden = adminRouteViewMode !== "list";
    if (timeline) {
        timeline.hidden = adminRouteViewMode !== "timeline";
        if (adminRouteViewMode === "timeline") timeline.innerHTML = adminRouteTimelineHtml();
    }
    if (controls) controls.hidden = adminRouteViewMode !== "list";
}

function renderAdminRouteSortedCards(container) {
    const target = container.querySelector("#adminRouteListView");
    if (target) target.innerHTML = adminRouteCardsHtml(adminRouteFilteredItems()) || '<p class="admin-route-empty">Немає точок із таким статусом.</p>';
    const count = container.querySelector("#adminRouteFilterCount");
    if (count) count.textContent = `Показано: ${adminRouteFilteredItems().length} із ${adminRouteCurrentItems.length}`;
}

// Адмін: перегляд збережених маршрутів (лише читання).
let adminRouteReportInitialized = false;

function adminRouteLocalDate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function initializeAdminRouteReport() {
    const repSelect = document.getElementById("adminRouteRepresentative");
    const dateInput = document.getElementById("adminRouteDate");
    const loadButton = document.getElementById("adminRouteLoadButton");
    if (!repSelect || !dateInput || !loadButton) return;
    if (!dateInput.value) dateInput.value = adminRouteLocalDate();
    if (!adminRouteReportInitialized) {
        loadButton.addEventListener("click", loadAdminRouteReport);
        adminRouteReportInitialized = true;
    }
    loadAdminRouteRepresentatives();
}

async function loadAdminRouteRepresentatives() {
    const select = document.getElementById("adminRouteRepresentative");
    if (!select) return;
    const previous = select.value;
    select.innerHTML = '<option value="">Завантаження...</option>';
    try {
        const response = await fetch(`${API_BASE_URL}/api/admin/representatives`, {
            headers: { "X-Telegram-Init-Data": telegram?.initData || "" },
            cache: "no-store"
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const reps = await response.json();
        if (!Array.isArray(reps)) throw new Error("Невірний формат списку торгових");
        select.replaceChildren();
        for (const rep of reps) {
            if (rep.isActive === false) continue;
            const option = document.createElement("option");
            option.value = String(rep.telegramId);
            option.textContent = rep.username ? `${rep.name} (@${rep.username})` : String(rep.name || rep.telegramId);
            select.appendChild(option);
        }
        if (previous && [...select.options].some(o => o.value === previous)) select.value = previous;
        if (!select.options.length) select.add(new Option("Торгових немає", ""));
    } catch (error) {
        console.error("Контроль маршрутів: торгові", error);
        select.innerHTML = '<option value="">Помилка завантаження торгових</option>';
    }
}

function adminRouteStatus(status) {
    const labels = {
        ordered: "📦 Замовлення оформлено",
        order_later: "🕒 Замовлення пізніше",
        no_order: "🚫 Без замовлення",
        closed: "🔒 Зачинено",
        pending: "⚪ Не завершено"
    };
    return labels[String(status || "").toLowerCase()] || "⚪ Не відвідано";
}

function adminRouteFormatTime(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso);
    return date.toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

async function loadAdminRouteReport() {
    const rep = document.getElementById("adminRouteRepresentative")?.value;
    const date = document.getElementById("adminRouteDate")?.value;
    const container = document.getElementById("adminRouteReport");
    const button = document.getElementById("adminRouteLoadButton");
    if (!container) return;
    if (!rep || !date) {
        container.textContent = "Оберіть торгового представника та дату.";
        return;
    }
    button.disabled = true;
    container.textContent = "⏳ Завантаження маршруту...";
    try {
        const params = new URLSearchParams({ telegramId: rep, date });
        const response = await fetch(`${API_BASE_URL}/api/admin/routes/report?${params}`, {
            headers: { "X-Telegram-Init-Data": telegram?.initData || "" },
            cache: "no-store"
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const report = await response.json();
        if (!report || !Array.isArray(report.items)) throw new Error("Невірний формат звіту");
        if (!report.hasSnapshot || report.items.length === 0) {
            container.innerHTML = '<p class="admin-route-empty">Немає збереженого маршруту за цю дату. Історичні призначення не відновлюються з поточного Excel.</p>';
            return;
        }
        const stats = [
            ["Заплановано", report.total], ["Відвідано", report.visited],
            ["Не відвідано", report.notVisited], ["Замовлень", report.ordered],
            ["Пізніше", report.later], ["Без замовлення", report.noOrder],
            ["Зачинено", report.closed], ["Очікують", report.pending]
        ];
        const summary = stats.map(([label, value]) => `<div class="admin-route-stat"><strong>${Number(value) || 0}</strong><span>${label}</span></div>`).join("");
        adminRouteCurrentItems = report.items.slice();
        const cards = adminRouteCardsHtml(adminRouteFilteredItems());
        container.innerHTML = `<div class="admin-route-stats">${summary}</div>
            <div class="admin-route-view-tabs">
                <button type="button" class="admin-route-view-button" data-view="list">📋 Список точок</button>
                <button type="button" class="admin-route-view-button" data-view="timeline">🕒 Хронологія</button>
            </div>
            <div id="adminRouteListControls">
            <div class="admin-route-sortbar">
                <label for="adminRouteSort">Сортування точок</label>
                <select id="adminRouteSort" class="admin-input">
                    <option value="route">За маршрутом</option>
                    <option value="visited-first">Відвідані спочатку</option>
                    <option value="unvisited-first">Не відвідані спочатку</option>
                    <option value="status">За статусом</option>
                    <option value="checkin-asc">За часом відмітки (раніше)</option>
                    <option value="checkin-desc">За часом відмітки (пізніше)</option>
                    <option value="name">За назвою (А–Я)</option>
                </select>
            </div>
            <div class="admin-route-filterbar">
                <label for="adminRouteStatusFilter">Фільтр за статусом</label>
                <select id="adminRouteStatusFilter" class="admin-input">
                    <option value="all">Усі точки</option>
                    <option value="visited">Відвідані</option>
                    <option value="unvisited">Не відвідані</option>
                    <option value="ordered">📦 Із замовленням</option>
                    <option value="order_later">🕒 Замовлення пізніше</option>
                    <option value="no_order">🚫 Без замовлення</option>
                    <option value="closed">🔒 Зачинені</option>
                    <option value="pending">⚪ Не завершені</option>
                </select>
                <span id="adminRouteFilterCount" class="admin-route-filter-count"></span>
            </div></div><div id="adminRouteListView" class="admin-route-shops">${cards || '<p class="admin-route-empty">Немає точок із таким статусом.</p>'}</div>
            <div id="adminRouteTimelineView" hidden></div>`;
        container.querySelectorAll(".admin-route-view-button").forEach(button => {
            button.addEventListener("click", () => {
                adminRouteViewMode = button.dataset.view;
                container.querySelectorAll(".admin-route-view-button").forEach(b => b.classList.toggle("active", b.dataset.view === adminRouteViewMode));
                renderAdminRouteView(container);
            });
            button.classList.toggle("active", button.dataset.view === adminRouteViewMode);
        });
        renderAdminRouteView(container);
        const sortSelect = container.querySelector("#adminRouteSort");
        if (sortSelect) {
            sortSelect.value = adminRouteSortMode;
            sortSelect.addEventListener("change", () => {
                adminRouteSortMode = sortSelect.value;
                renderAdminRouteSortedCards(container);
            });
        }
        const filterSelect = container.querySelector("#adminRouteStatusFilter");
        if (filterSelect) {
            filterSelect.value = adminRouteStatusFilter;
            filterSelect.addEventListener("change", () => {
                adminRouteStatusFilter = filterSelect.value;
                renderAdminRouteSortedCards(container);
            });
        }
        renderAdminRouteSortedCards(container);
    } catch (error) {
        console.error("Контроль маршрутів: звіт", error);
        container.textContent = `Не вдалося завантажити звіт: ${error.message}`;
    } finally {
        button.disabled = false;
    }
}

// ViAr CRM v14.1: redesigned shop profile. Sensitive fields come from admin-only API responses.
(function initializeShopCardV141() {
  const open = document.getElementById("openShopCardButton");
  const modal = document.getElementById("shopCardModal");
  const close = document.getElementById("closeShopCardButton");
  const details = document.getElementById("shopCardDetails");
  if (!open || !modal || !details) return;
  let cardData = null;
  let activeTab = "analytics";
  const esc = value => escapeHtml(String(value ?? ""));
  const empty = value => value === null || value === undefined || String(value).trim() === "" ? "Не вказано" : String(value);
  const normalizePhone = value => {
    const digits = String(value || '').replace(/\D/g, '');
    if (/^0\d{9}$/.test(digits)) return '+38' + digits;
    if (/^380\d{9}$/.test(digits)) return '+' + digits;
    if (/^80\d{9}$/.test(digits)) return '+3' + digits;
    return digits.length >= 9 && digits.length <= 15 ? (String(value).trim().startsWith('+') ? '+' : '') + digits : '';
  };
  const money = value => `${Number(value || 0).toLocaleString("uk-UA", {maximumFractionDigits:2})} ₴`;
  const formatDate = value => { if (!value) return "Ще немає"; const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("uk-UA"); };
  const line = (label, value, icon) => `<div class="sc-info-row"><span class="sc-row-icon" aria-hidden="true">${icon}</span><div><small>${esc(label)}</small><strong>${esc(empty(value))}</strong></div></div>`;
  const lock = enabled => { document.body.classList.toggle("shop-profile-open", enabled); };
  function dismiss() { modal.hidden = true; lock(false); cardData = null; }
  close?.addEventListener("click", dismiss);
  modal.addEventListener("click", event => { if (event.target === modal) dismiss(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !modal.hidden) dismiss(); });
  function render() {
    const d = cardData; if (!d) return;
    const admin = Object.prototype.hasOwnProperty.call(d, "code1C");
    const rawPhone = String(d.phone || "").trim();
    // Only a saved contact number can be dialed; retain one leading + for international calls.
    const phone = normalizePhone(rawPhone);
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address || d.name || "")}`;
    let html = `<div class="sc-hero"><span class="sc-eyebrow">ТОРГОВА ТОЧКА · #${esc(d.id)}</span><h2>${esc(d.name)}</h2><div class="sc-location">📍 ${esc(empty(d.district))} · ${esc(empty(d.address))}</div></div>`;
    html += `<div class="sc-actions"><button type="button" id="scCallCopy" class="sc-action${phone ? '' : ' is-disabled'}" ${phone ? '' : 'disabled'}><span>📞</span>Зателефонувати</button><a class="sc-action" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer"><span>📍</span>На карті</a><button class="sc-action" id="scHistory" type="button"><span>🕘</span>Історія</button></div>`;
    html += `<section class="sc-panel"><h3>Контактна інформація</h3>${line("Адреса",d.address,"📍")}${phone ? `<div class="sc-info-row"><span class="sc-row-icon" aria-hidden="true">📞</span><div><small>Телефон</small><button type="button" id="scPhoneCopy" style="border:0;background:transparent;padding:0;color:inherit;text-decoration:underline;text-underline-offset:3px;font-weight:650;font:inherit;cursor:pointer">${esc(d.phone)}</button></div></div>` : line("Телефон",d.phone,"📞")}${line("Контактна особа",d.contactPerson,"👤")}${d.note ? line("Коментар",d.note,"📝") : ''}</section>`;
    html += `<div class="sc-stats"><div><small>Усього замовлень</small><strong>${esc(d.orderCount ?? 0)}</strong></div><div><small>Останнє замовлення</small><strong class="sc-date">${esc(formatDate(d.lastOrder))}</strong></div></div>`;
    if (admin) {
      html += `<section class="sc-panel sc-admin"><div class="sc-panel-head"><h3>Для адміністратора</h3><span>🛡️</span></div><div class="sc-tabs" role="tablist"><button type="button" data-sc-tab="analytics" class="${activeTab === 'analytics' ? 'active' : ''}">Аналітика</button><button type="button" data-sc-tab="data" class="${activeTab === 'data' ? 'active' : ''}">Дані 1С</button></div>`;
      if (activeTab === "analytics") {
        html += `<div class="sc-finance"><div><small>Виручка · 30 днів</small><strong>${esc(money(d.revenue30))}</strong></div><div><small>Прибуток · 30 днів</small><strong>${esc(money(d.profit30))}</strong></div></div><p class="sc-muted">Завершених продажів: ${esc(d.completedCount30 ?? 0)}. Показники зіставляються за кодом 1С.</p>`;
      } else {
        html += `<div class="sc-data-line"><span>Код 1С</span><strong>${esc(empty(d.code1C))}</strong></div><div class="sc-data-line"><span>Тип ціни</span><strong>${esc(empty(d.priceType))}</strong></div>`;
      }
      html += `</section><p class="sc-muted">Контакти редагуються в адмінці: Керування → Торгові точки.</p>`;
    }
    details.innerHTML = html;
    details.querySelectorAll('[data-sc-tab]').forEach(button => button.addEventListener('click', () => { activeTab = button.dataset.scTab; render(); }));
    details.querySelector('#scHistory')?.addEventListener('click', () => { dismiss(); document.getElementById('historyButton')?.click(); });
    const showCopyToast = (message) => {
      let toast = document.getElementById('scCopyToast');
      if (!toast) {
        toast = document.createElement('div'); toast.id = 'scCopyToast';
        toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
        Object.assign(toast.style, {position:'fixed',bottom:'max(24px, env(safe-area-inset-bottom))',left:'50%',transform:'translateX(-50%)',background:'#202b38',color:'#fff',padding:'11px 18px',borderRadius:'12px',boxShadow:'0 6px 24px #0004',fontSize:'14px',fontWeight:'600',zIndex:'2147483647',maxWidth:'90vw',textAlign:'center',pointerEvents:'none',transition:'opacity .2s'});
        document.body.appendChild(toast);
      }
      toast.textContent = message; toast.style.opacity = '1';
      clearTimeout(showCopyToast.timer);
      showCopyToast.timer = setTimeout(() => { toast.style.opacity = '0'; }, 2200);
    };
    const copyNumber = async () => {
      if (!phone) return;
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(phone);
        else {
          const input = document.createElement('textarea'); input.value = phone;
          Object.assign(input.style,{position:'fixed',opacity:'0',left:'-9999px'});
          document.body.appendChild(input); input.focus(); input.select();
          const ok = document.execCommand('copy'); input.remove();
          if (!ok) throw new Error('copy');
        }
        showCopyToast('✓ Номер скопійовано');
      } catch (_) { showCopyToast('Не вдалося скопіювати номер'); }
    };
    details.querySelector('#scCallCopy')?.addEventListener('click', copyNumber);
    details.querySelector('#scPhoneCopy')?.addEventListener('click', copyNumber);

  }
  open.addEventListener('click', async () => {
    const shop = getSelectedShop(); if (!shop) return;
    activeTab = 'analytics'; modal.hidden = false; lock(true);
    modal.querySelector('.shop-card-modal-inner').scrollTop = 0;
    details.innerHTML = '<div class="sc-loading">Завантажуємо інформацію про точку…</div>';
    try {
      const initData = window.Telegram?.WebApp?.initData || '';
      if (!initData) throw new Error('Відкрийте CRM через Telegram');
      const response = await fetch(`${API_BASE_URL}/api/crm/shop-card/${Number(shop.id)}`, {cache:'no-store',headers:{'X-Telegram-Init-Data':initData}});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json(); if (modal.hidden) return;
      cardData = data; render();
    } catch (error) { details.innerHTML = `<p class="sc-error">Не вдалося завантажити картку: ${esc(error.message)}</p>`; }
  });
  setTimeout(() => { open.hidden = !getSelectedShop(); }, 0);
})();

// v17.1 owner-only preview; independent of ordinary order submission.
function queueLoyaltyPreview() {
    if (!telegram?.initData) return;
    clearTimeout(queueLoyaltyPreview.timer);
    queueLoyaltyPreview.controller?.abort();
    const button = elements.drawerSendButton;
    if (!button) return;
    let card = document.getElementById('loyaltyCartPreview');
    if (!card) {
        card = document.createElement('section'); card.id = 'loyaltyCartPreview';
        card.style.cssText = 'margin:12px 0;padding:14px;border-radius:14px;background:#a91f30;color:#fff;display:none';
        button.before(card);
    }
    const shop = getSelectedShop();
    card.style.display = shop && state.drawerMode !== 'return' ? 'block' : 'none';
    if (!shop || state.drawerMode === 'return') return;
    card.textContent = '🎄 Новорічна акція · перевірка умов…';
    queueLoyaltyPreview.timer = setTimeout(async () => {
        const controller = new AbortController(); queueLoyaltyPreview.controller = controller;
        const timeout = setTimeout(() => controller.abort(), 7000);
        try {
            const items = state.orderCart.map(i => ({article:String(i.article),unit:i.unit,quantity:Number(i.quantity)}));
            const r = await fetch(API_BASE_URL+'/api/crm/loyalty/quote', {method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':telegram.initData},body:JSON.stringify({shopId:Number(shop.id),items}),signal:controller.signal});
            const q = await r.json(); if (!r.ok) throw Error(q.error || 'Перевірка недоступна');
            if (controller.signal.aborted) return;
            if (Math.abs(q.total-calculateCartTotal())>0.009) { card.textContent='⚠ Ціни не збігаються: кошик '+formatMoney(calculateCartTotal())+' грн · сервер '+formatMoney(q.total)+' грн. Оновіть застосунок.'; return; }
            const title = document.createElement('strong'); title.textContent = '🎄 '+q.name;
            const note = document.createElement('p'); note.textContent = 'DEV · '+q.used+'/'+q.allowed+' обертань · '+formatMoney(q.total)+' / '+formatMoney(q.minimum)+' грн';
            const progress = document.createElement('progress'); progress.max = Math.max(1,q.minimum); progress.value = Math.min(q.total,progress.max); progress.style.cssText='width:100%;accent-color:#f1cb70';
            const message = document.createElement('p'); message.textContent = q.eligible ? '✓ Умови виконано.' : 'До обертання залишилось '+formatMoney(Math.max(0,q.minimum-q.total))+' грн';
            card.replaceChildren(title,note,progress,message);
            if(q.last) { const last=document.createElement('p'); last.textContent='Збережений результат: '+q.last.sectors[q.last.index].name; card.append(last); }
            if(q.eligible || q.last) { const b=document.createElement('button'); b.type='button'; b.textContent=q.eligible?'🎁 Відкрити колесо':'Переглянути результат'; b.style.cssText='width:100%;padding:12px;border-radius:10px;border:0;background:#f1cb70;color:#382125'; b.onclick=()=>window.openLoyaltyCart?.(Number(shop.id)); card.append(b); }

        } catch(e) { if (queueLoyaltyPreview.controller === controller && !controller.signal.aborted) card.textContent='🎄 '+e.message+' · замовлення доступне'; else if (queueLoyaltyPreview.controller === controller && card.textContent.includes('перевірка умов')) card.textContent='🎄 Перевірка недоступна · замовлення доступне'; }
        finally {clearTimeout(timeout);}
    },350);
}
