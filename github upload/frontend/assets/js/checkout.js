/**
 * FURNITURE COMPANY - CHECKOUT & ORDER PLACEMENT JAVASCRIPT
 * Fully integrated with Admin Shipping Rates (36 States & UTs), Dynamic Payment Options,
 * UPI QR/ID display, and Relational Database Order Processing.
 */

const CheckoutPage = {
    customer: null,
    cartData: null,
    publicSettings: null,
    shippingInfo: {
        shipping_charge: 0,
        cod_charge: 0,
        is_free: true,
        is_deliverable: true
    },
    isSubmitting: false,

    async init() {
        const customer = await Auth.check();
        if (!customer) {
            window.location.href = '/pages/login.html?next=' + encodeURIComponent('/pages/checkout.html');
            return;
        }
        this.customer = customer;

        const items = Cart.get();
        if (items.length === 0) {
            window.location.href = '/pages/cart.html';
            return;
        }

        // Render initial summary immediately from client Cart so user doesn't see ₹0 while loading
        this.renderInitialSummary(items);

        await Promise.all([
            this.loadPublicSettings(),
            this.loadCartVerification(items),
            this.checkCustomerProfile()
        ]);

        this.bindEvents();
        // Initial shipping calculation if state is already filled
        this.recalculateShipping();
    },

    renderInitialSummary(items) {
        const subtotal = items.reduce((sum, i) => sum + ((parseFloat(i.price) || 0) * (parseInt(i.quantity) || 1)), 0);
        const shipping = subtotal >= 15000 || subtotal === 0 ? 0 : 999;
        const discount = subtotal > 30000 ? Math.round(subtotal * 0.05 * 100) / 100 : 0;
        const total = Math.max(0, subtotal - discount + shipping);

        const initialData = {
            items: items.map(i => ({
                product_id: i.product_id,
                product_name: i.product_name || i.name || 'Furniture Item',
                image_url: i.image_url || '/assets/images/placeholder.png',
                price: parseFloat(i.price) || 0,
                quantity: parseInt(i.quantity) || 1,
                item_total: (parseFloat(i.price) || 0) * (parseInt(i.quantity) || 1)
            })),
            subtotal: subtotal,
            shipping: shipping,
            discount: discount,
            total: total
        };
        this.cartData = initialData;
        this.renderCheckoutSummary(initialData);
    },

    async loadPublicSettings() {
        try {
            const res = await fetch(`${API_BASE}/settings/public`, { credentials: 'include' });
            const data = await res.json();
            if (data.success && data.settings) {
                this.publicSettings = data.settings;
                this.renderPaymentMethods(data.settings.payment_methods, data.settings.upi);
            }
        } catch (e) {
            console.error('Settings load error:', e);
            this.renderPaymentMethodsFallback();
        }
    },

    renderPaymentMethods(methods = {}, upiDetails = {}) {
        const container = document.getElementById('payment-options-container');
        if (!container) return;

        const options = [];

        if (methods.upi && methods.upi.is_enabled) {
            options.push({
                id: 'pay-method-upi',
                value: 'UPI',
                title: 'Direct UPI (Instant PhonePe, GPay, Paytm)',
                desc: 'Zero transaction fee, immediate order processing',
                checked: methods.upi.is_default || true
            });
        }

        if (methods.razorpay && methods.razorpay.is_enabled) {
            options.push({
                id: 'pay-method-rzp',
                value: 'Razorpay',
                title: 'Razorpay Payment Gateway',
                desc: 'Credit/Debit Cards, NetBanking, UPI, Wallets',
                checked: methods.razorpay.is_default
            });
        }

        if (methods.cards && methods.cards.is_enabled) {
            options.push({
                id: 'pay-method-card',
                value: 'Credit Card',
                title: 'Credit / Debit Cards',
                desc: 'Visa, MasterCard, RuPay, Amex',
                checked: methods.cards.is_default
            });
        }

        if (methods.netbanking && methods.netbanking.is_enabled) {
            options.push({
                id: 'pay-method-nb',
                value: 'Net Banking',
                title: 'Net Banking',
                desc: 'All major Indian commercial and private banks',
                checked: methods.netbanking.is_default
            });
        }

        if (methods.cod && methods.cod.is_enabled) {
            options.push({
                id: 'pay-method-cod',
                value: 'Cash',
                title: 'Cash on Delivery (COD)',
                desc: 'Pay upon doorstep delivery and inspection',
                checked: methods.cod.is_default
            });
        }

        if (options.length === 0) {
            this.renderPaymentMethodsFallback();
            return;
        }

        // Ensure at least one is checked
        if (!options.some(o => o.checked)) options[0].checked = true;

        container.innerHTML = options.map(opt => `
            <label class="payment-option-card">
                <input type="radio" name="payment_method" value="${opt.value}" ${opt.checked ? 'checked' : ''} onchange="CheckoutPage.handlePaymentMethodChange(this.value)">
                <div class="payment-option-info">
                    <div style="font-size: 0.9375rem; font-weight: 600;">${opt.title}</div>
                    <div style="font-size: 0.75rem; color: #6B7280;">${opt.desc}</div>
                </div>
            </label>
        `).join('');

        // Preload UPI preview info
        if (upiDetails) {
            const upiBox = document.getElementById('upi-checkout-details');
            const upiQr = document.getElementById('upi-checkout-qr');
            const upiVpa = document.getElementById('upi-checkout-vpa');
            const upiInst = document.getElementById('upi-instructions-text');

            if (upiVpa && upiDetails.vpa) upiVpa.textContent = upiDetails.vpa;
            if (upiInst && upiDetails.instructions) upiInst.textContent = upiDetails.instructions;
            if (upiQr) {
                upiQr.src = upiDetails.qr_image_url || `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=upi://pay?pa=${encodeURIComponent(upiDetails.vpa || 'furnicraft@icici')}`;
            }

            const checkedVal = (document.querySelector('input[name="payment_method"]:checked') || {}).value;
            if (upiBox) {
                upiBox.style.display = checkedVal === 'UPI' ? 'block' : 'none';
            }
        }
    },

    renderPaymentMethodsFallback() {
        const container = document.getElementById('payment-options-container');
        if (!container) return;
        container.innerHTML = `
            <label class="payment-option-card">
                <input type="radio" name="payment_method" value="UPI" checked onchange="CheckoutPage.handlePaymentMethodChange(this.value)">
                <div class="payment-option-info">
                    <div>UPI (Google Pay, PhonePe, Paytm, BHIM)</div>
                    <div style="font-size: 0.75rem; color: #6B7280;">Instant zero-fee payment</div>
                </div>
            </label>
            <label class="payment-option-card">
                <input type="radio" name="payment_method" value="Cash" onchange="CheckoutPage.handlePaymentMethodChange(this.value)">
                <div class="payment-option-info">
                    <div>Cash on Delivery</div>
                    <div style="font-size: 0.75rem; color: #6B7280;">Pay upon safe delivery</div>
                </div>
            </label>
        `;
    },

    handlePaymentMethodChange(method) {
        const upiBox = document.getElementById('upi-checkout-details');
        if (upiBox) {
            upiBox.style.display = method === 'UPI' ? 'block' : 'none';
        }
        this.recalculateShipping();
    },

    async checkCustomerProfile() {
        try {
            const res = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
            const data = await res.json();
            if (data.success && data.customer) {
                this.customer = data.customer;
                this.prefillCustomer(data.customer);
            }
        } catch (e) {
            console.error('Customer check error:', e);
        }
    },

    prefillCustomer(cust) {
        const nameInput = document.getElementById('cust-name');
        const emailInput = document.getElementById('cust-email');
        const phoneInput = document.getElementById('cust-phone');
        const addressInput = document.getElementById('cust-address');
        const cityInput = document.getElementById('cust-city');
        const stateSelect = document.getElementById('cust-state');
        const pinInput = document.getElementById('cust-pincode');

        if (nameInput) nameInput.value = cust.name || '';
        if (emailInput) {
            emailInput.value = cust.email || '';
            emailInput.readOnly = true;
        }
        if (phoneInput) phoneInput.value = cust.phone || '';
        if (addressInput) addressInput.value = cust.address || '';
        if (cityInput) cityInput.value = cust.city || '';
        if (stateSelect && cust.state) {
            stateSelect.value = cust.state;
        }
        if (pinInput) pinInput.value = cust.pincode || '';
    },

    async loadCartVerification(items) {
        try {
            const res = await fetch(`${API_BASE}/cart/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ items: items })
            });
            const data = await res.json();
            if (data.success) {
                this.cartData = data;
                this.renderCheckoutSummary(data);
            }
        } catch (e) {
            console.error('Cart verify error:', e);
        }
    },

    async recalculateShipping() {
        if (!this.cartData) return;

        const stateSelect = document.getElementById('cust-state');
        const state = stateSelect ? stateSelect.value : '';
        const paymentRadio = document.querySelector('input[name="payment_method"]:checked');
        const paymentMethod = paymentRadio ? paymentRadio.value : 'UPI';
        const subtotal = this.cartData.subtotal || 0;

        const notice = document.getElementById('shipping-state-notice');

        if (!state) {
            if (notice) notice.style.display = 'none';
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/shipping/calculate?state=${encodeURIComponent(state)}&subtotal=${subtotal}&payment_method=${encodeURIComponent(paymentMethod)}`);
            const data = await res.json();

            if (data.success) {
                this.shippingInfo = data;
                const shippingEl = document.getElementById('checkout-shipping');
                const codRow = document.getElementById('checkout-cod-row');
                const codFeeEl = document.getElementById('checkout-cod-fee');
                const totalEl = document.getElementById('checkout-total');
                const submitBtn = document.getElementById('place-order-btn');

                if (notice) {
                    notice.style.display = 'block';
                    if (!data.is_deliverable) {
                        notice.style.background = '#FEE2E2';
                        notice.style.color = '#991B1B';
                        notice.textContent = `⚠️ We currently do not offer delivery to ${data.state_name}. Please choose another delivery address.`;
                        if (submitBtn) submitBtn.disabled = true;
                    } else if (data.is_free) {
                        notice.style.background = '#D1FAE5';
                        notice.style.color = '#065F46';
                        notice.textContent = `✓ Qualified for FREE Pan-India Furniture Delivery to ${data.state_name}!`;
                        if (submitBtn) submitBtn.disabled = false;
                    } else {
                        const remaining = Math.max(0, (data.free_shipping_threshold || 15000) - subtotal);
                        notice.style.background = '#FEF3C7';
                        notice.style.color = '#92400E';
                        notice.textContent = `Standard delivery to ${data.state_name}: ${formatPrice(data.shipping_charge)}. (Add ${formatPrice(remaining)} more for Free Shipping!)`;
                        if (submitBtn) submitBtn.disabled = false;
                    }
                }

                if (shippingEl) {
                    shippingEl.textContent = data.is_free ? 'FREE' : formatPrice(data.shipping_charge);
                }

                let finalTotal = subtotal + data.shipping_charge - (this.cartData.discount || 0);

                if (paymentMethod === 'Cash' && data.cod_charge > 0) {
                    if (codRow && codFeeEl) {
                        codRow.style.display = 'flex';
                        codFeeEl.textContent = formatPrice(data.cod_charge);
                    }
                    finalTotal += data.cod_charge;
                } else if (codRow) {
                    codRow.style.display = 'none';
                }

                this.updateCodAdvanceDisplay(finalTotal, paymentMethod);
                if (totalEl) totalEl.textContent = formatPrice(finalTotal);
            }
        } catch (e) {
            console.error('Shipping calculation error:', e);
        }
    },

    renderCheckoutSummary(data) {
        const listEl = document.getElementById('checkout-items-list');
        const subtotalEl = document.getElementById('checkout-subtotal');
        const shippingEl = document.getElementById('checkout-shipping');
        const discountEl = document.getElementById('checkout-discount');
        const discountRow = document.getElementById('checkout-discount-row');
        const totalEl = document.getElementById('checkout-total');

        if (listEl) {
            listEl.innerHTML = data.items.map(i => `
                <div class="checkout-item-compact">
                    <img src="${i.image_url}" alt="${i.product_name}" class="checkout-item-thumb" onerror="handleImgError(this)">
                    <div style="flex: 1;">
                        <div style="font-weight: 600; font-size: 0.875rem;">${i.product_name}</div>
                        <div style="color: #6B7280; font-size: 0.75rem;">Qty: ${i.quantity} × ${formatPrice(i.price)}</div>
                    </div>
                    <div style="font-weight: 700; font-size: 0.875rem;">${formatPrice(i.item_total)}</div>
                </div>
            `).join('');
        }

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
        const paymentRadio = document.querySelector('input[name="payment_method"]:checked');
        this.updateCodAdvanceDisplay(data.total || 0, paymentRadio ? paymentRadio.value : 'UPI');
    },

    getCodAdvancePercent() {
        const methods = (this.publicSettings && this.publicSettings.payment_methods) || {};
        const pct = Number((methods.cod || {}).advance_percent);
        return Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 10;
    },

    updateCodAdvanceDisplay(orderTotal, paymentMethod) {
        const advanceRow = document.getElementById('checkout-cod-advance-row');
        const remainingRow = document.getElementById('checkout-cod-remaining-row');
        const advanceEl = document.getElementById('checkout-cod-advance');
        const remainingEl = document.getElementById('checkout-cod-remaining');
        const labelEl = document.getElementById('checkout-cod-advance-label');
        const submitBtn = document.getElementById('place-order-btn');
        const pct = this.getCodAdvancePercent();

        if (paymentMethod === 'Cash' && pct > 0 && orderTotal > 0) {
            let advance = Math.round(orderTotal * (pct / 100) * 100) / 100;
            if (advance < 1) advance = 1;
            const remaining = Math.max(0, Math.round((orderTotal - advance) * 100) / 100);
            if (advanceRow) advanceRow.style.display = 'flex';
            if (remainingRow) remainingRow.style.display = 'flex';
            if (labelEl) labelEl.textContent = `Pay now to confirm COD (${pct}%)`;
            if (advanceEl) advanceEl.textContent = formatPrice(advance);
            if (remainingEl) remainingEl.textContent = formatPrice(remaining);
            if (submitBtn && !this.isSubmitting) submitBtn.textContent = `Pay ${formatPrice(advance)} to Confirm COD`;
        } else {
            if (advanceRow) advanceRow.style.display = 'none';
            if (remainingRow) remainingRow.style.display = 'none';
            if (submitBtn && !this.isSubmitting) submitBtn.textContent = 'Place Order & Pay';
        }
    },

    bindEvents() {
        const form = document.getElementById('checkout-form');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.placeOrder();
            });
        }

        const stateSelect = document.getElementById('cust-state');
        if (stateSelect) {
            stateSelect.addEventListener('change', () => {
                this.recalculateShipping();
            });
        }
    },

    async placeOrder() {
        if (this.isSubmitting) return;

        const name = document.getElementById('cust-name').value.trim();
        const email = document.getElementById('cust-email').value.trim();
        const phone = document.getElementById('cust-phone').value.trim();
        const address = document.getElementById('cust-address').value.trim();
        const city = document.getElementById('cust-city').value.trim();
        const stateSelect = document.getElementById('cust-state');
        const state = stateSelect ? stateSelect.value : '';
        const pincode = document.getElementById('cust-pincode').value.trim();

        if (!name || !email || !phone || !address || !city || !state || !pincode) {
            showToast('Please fill in all required delivery details including State', 'error');
            return;
        }

        if (this.shippingInfo && !this.shippingInfo.is_deliverable) {
            showToast(`We do not currently deliver to ${state}. Please select an alternate destination.`, 'error');
            return;
        }

        // Get selected payment method
        const paymentRadio = document.querySelector('input[name="payment_method"]:checked');
        const paymentMethod = paymentRadio ? paymentRadio.value : 'UPI';

        const submitBtn = document.getElementById('place-order-btn');
        this.isSubmitting = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<span>Processing Order with Backend...</span>';
        }

        const items = Cart.get();
        const payload = {
            customer_id: this.customer ? this.customer.customer_id : null,
            customer: {
                name, email, phone, address, city, state, pincode
            },
            items: items.map(i => ({
                product_id: i.product_id,
                quantity: i.quantity,
                unit_price: i.price,
                discount: 0
            })),
            payment_method: paymentMethod
        };

        const endpoints = [`${API_BASE}/orders`, `${API_BASE}/orders/place`, '/orders'];
        let lastError = 'Server connection error. Please try again.';
        let retriedLogin = false;

        try {
            for (const url of endpoints) {
                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify(payload)
                    });

                    const rawText = await res.text();
                    let data;
                    try {
                        data = JSON.parse(rawText);
                    } catch (jsonErr) {
                        lastError = `Server returned HTTP ${res.status}: ${res.statusText || 'Unexpected response'}`;
                        if (res.status === 404) continue;
                        throw new Error(lastError);
                    }

                    if (res.ok && data.success) {
                        Cart.clear();
                        showToast('Order confirmed successfully!', 'success');
                        setTimeout(() => {
                            window.location.href = `/pages/order-confirmation.html?id=${data.order_id}`;
                        }, 600);
                        return;
                    }

                    lastError = data.error || `Server error (${res.status}): Failed to place order.`;
                    if (res.status === 401 || data.login_required) {
                        if (!retriedLogin) {
                            retriedLogin = true;
                            const restored = await Auth.restoreSession(email || phone);
                            if (restored.customer) {
                                this.customer = restored.customer;
                                payload.customer_id = restored.customer.customer_id;
                                continue;
                            }
                        }
                        showToast('Please login or sign up to place this order.', 'error');
                        setTimeout(() => {
                            window.location.href = '/pages/login.html?next=' + encodeURIComponent('/pages/checkout.html');
                        }, 600);
                        return;
                    }
                    if (res.status === 404) continue;
                    showToast(lastError, 'error');
                    this.isSubmitting = false;
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerHTML = 'Place Order & Pay';
                    }
                    return;
                } catch (inner) {
                    lastError = inner && inner.message ? inner.message : lastError;
                    continue;
                }
            }

            showToast(navigator.onLine === false
                ? 'You are currently offline. Please check your internet connection.'
                : lastError, 'error');
            this.isSubmitting = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Place Order & Pay';
            }
        } catch (e) {
            console.error('Order error:', e);
            showToast(navigator.onLine === false
                ? 'You are currently offline. Please check your internet connection.'
                : (e.message || lastError), 'error');
            this.isSubmitting = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Place Order & Pay';
            }
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    CheckoutPage.init();
});
