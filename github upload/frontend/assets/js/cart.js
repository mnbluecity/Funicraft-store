/**
 * FURNITURE COMPANY - SHOPPING CART JAVASCRIPT
 */

const CartPage = {
    verifiedData: null,

    async init() {
        await this.loadAndVerify();
    },

    async loadAndVerify() {
        const cartTable = document.getElementById('cart-items-container');
        const emptyState = document.getElementById('cart-empty-state');
        const contentWrap = document.getElementById('cart-content-wrapper');

        const items = Cart.get();
        if (items.length === 0) {
            if (contentWrap) contentWrap.style.display = 'none';
            if (emptyState) emptyState.style.display = 'block';
            return;
        }

        if (contentWrap) contentWrap.style.display = 'grid';
        if (emptyState) emptyState.style.display = 'none';

        try {
            const res = await fetch(`${API_BASE}/cart/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: items })
            });
            const data = await res.json();
            if (data.success) {
                this.verifiedData = data;
                this.renderItems(data.items);
                this.renderSummary(data);
            }
        } catch (e) {
            console.error('Cart verify error:', e);
            showToast('Failed to verify live prices. Using local storage.', 'error');
            this.renderLocalFallback(items);
        }
    },

    renderItems(items) {
        const container = document.getElementById('cart-items-container');
        if (!container) return;

        let html = '';
        items.forEach(item => {
            const outOfStockWarning = !item.in_stock
                ? `<span class="badge badge-red" style="margin-left: 8px;">Out of Stock</span>`
                : '';

            html += `
                <div class="cart-item-row" data-id="${item.product_id}">
                    <div class="cart-item-info">
                        <img src="${item.image_url}" alt="${item.product_name}" class="cart-item-img" onerror="handleImgError(this)">
                        <div>
                            <h4 class="cart-item-title">
                                <a href="/pages/product-details.html?id=${item.product_id}">${item.product_name}</a>
                                ${outOfStockWarning}
                            </h4>
                            <p class="cart-item-unit">Unit: ${item.unit} | Max Available: ${item.stock_quantity}</p>
                            <span class="cart-item-price-mobile">${formatPrice(item.price)}</span>
                        </div>
                    </div>
                    <div class="cart-item-price">${formatPrice(item.price)}</div>
                    <div class="cart-item-qty">
                        <div class="qty-control">
                            <button type="button" class="qty-btn" onclick="CartPage.changeQty(${item.product_id}, ${item.quantity - 1})">-</button>
                            <input type="number" class="qty-input" value="${item.quantity}" min="1" max="${item.stock_quantity}" 
                                   onchange="CartPage.changeQty(${item.product_id}, this.value)">
                            <button type="button" class="qty-btn" onclick="CartPage.changeQty(${item.product_id}, ${item.quantity + 1})" 
                                    ${item.quantity >= item.stock_quantity ? 'disabled' : ''}>+</button>
                        </div>
                    </div>
                    <div class="cart-item-total">${formatPrice(item.item_total)}</div>
                    <div class="cart-item-action">
                        <button type="button" class="btn-remove-item" onclick="CartPage.removeItem(${item.product_id})" title="Remove item">
                            ✕
                        </button>
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;
    },

    renderSummary(data) {
        const subtotalEl = document.getElementById('summary-subtotal');
        const shippingEl = document.getElementById('summary-shipping');
        const discountEl = document.getElementById('summary-discount');
        const totalEl = document.getElementById('summary-total');
        const discountRow = document.getElementById('summary-discount-row');

        if (subtotalEl) subtotalEl.textContent = formatPrice(data.subtotal);
        if (shippingEl) shippingEl.textContent = data.shipping === 0 ? 'FREE' : formatPrice(data.shipping);
        
        if (discountEl && discountRow) {
            if (data.discount > 0) {
                discountRow.style.display = 'flex';
                discountEl.textContent = '-' + formatPrice(data.discount);
            } else {
                discountRow.style.display = 'none';
            }
        }

        if (totalEl) totalEl.textContent = formatPrice(data.total);
    },

    async changeQty(productId, newQty) {
        const qty = parseInt(newQty, 10);
        if (isNaN(qty) || qty < 1) {
            Cart.remove(productId);
        } else {
            Cart.updateQty(productId, qty);
        }
        await this.loadAndVerify();
    },

    async removeItem(productId) {
        Cart.remove(productId);
        showToast('Item removed from cart', 'info');
        await this.loadAndVerify();
    },

    renderLocalFallback(items) {
        let subtotal = 0;
        items.forEach(i => subtotal += (i.price * i.quantity));
        const shipping = subtotal > 15000 ? 0 : 999;
        const total = subtotal + shipping;
        this.renderItems(items.map(i => ({ ...i, stock_quantity: 99, item_total: i.price * i.quantity, in_stock: true })));
        this.renderSummary({ subtotal, shipping, discount: 0, total });
    },

    proceedToCheckout() {
        const items = Cart.get();
        if (items.length === 0) {
            showToast('Your cart is empty!', 'error');
            return;
        }
        window.location.href = '/pages/checkout.html';
    }
};
