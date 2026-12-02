/**
 * FURNICRAFT ADMIN PANEL - MASTER JAVASCRIPT CONTROLLER
 */

const API_ADMIN = '/api/admin';

function formatINR(val) {
    if (val === null || val === undefined) return '₹0';
    return '₹' + Number(val).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function handleImgError(el) {
    el.onerror = null;
    el.src = 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=200&q=80';
}

function showAdminToast(message, type = 'info') {
    let container = document.getElementById('admin-toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'admin-toast-container';
        container.style.cssText = 'position: fixed; bottom: 24px; right: 24px; z-index: 9999; display: flex; flex-direction: column; gap: 8px;';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    let icon = 'ℹ️';
    if (type === 'success') icon = '✓';
    if (type === 'error') icon = '✕';

    toast.innerHTML = `
        <span style="font-weight: 800; font-size: 1.1rem;">${icon}</span>
        <span style="font-size: 0.875rem;">${message}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(15px)';
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

const AdminApp = {
    currentAdmin: null,
    activeView: 'overview',
    allCategories: [],

    async init() {
        this.bindNavigation();
        const authed = await this.checkSession();
        if (!authed) return;

        await this.loadCategoriesCache();
        this.switchView('overview');
    },

    async checkSession() {
        try {
            const res = await fetch(`${API_ADMIN}/auth/me`);
            const data = await res.json();
            if (data.success && data.admin) {
                this.currentAdmin = data.admin;
                const topName = document.getElementById('topbar-admin-name');
                if (topName) topName.textContent = data.admin.username;
                const sideUser = document.getElementById('sidebar-admin-user');
                if (sideUser) sideUser.textContent = data.admin.username;
                return true;
            } else {
                window.location.href = '/admin/login';
                return false;
            }
        } catch (e) {
            console.warn('Session verification error:', e);
            window.location.href = '/admin/login';
            return false;
        }
    },

    toggleSidebar() {
        const sidebar = document.getElementById('admin-sidebar') || document.querySelector('.admin-sidebar');
        const backdrop = document.getElementById('admin-sidebar-backdrop');
        if (sidebar) sidebar.classList.toggle('open');
        if (backdrop) backdrop.classList.toggle('open');
    },

    closeSidebar() {
        const sidebar = document.getElementById('admin-sidebar') || document.querySelector('.admin-sidebar');
        const backdrop = document.getElementById('admin-sidebar-backdrop');
        if (sidebar) sidebar.classList.remove('open');
        if (backdrop) backdrop.classList.remove('open');
    },

    bindNavigation() {
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const view = btn.getAttribute('data-view');
                if (view) this.switchView(view);
            });
        });

        // Close sidebar on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.closeSidebar();
        });
    },

    switchView(viewName) {
        this.activeView = viewName;

        // Auto close sidebar on tablet/mobile when a view is selected
        if (window.innerWidth <= 992) {
            this.closeSidebar();
        }

        // Update active class on nav items
        document.querySelectorAll('.nav-item').forEach(btn => {
            if (btn.getAttribute('data-view') === viewName) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Hide all view sections
        document.querySelectorAll('.admin-view-panel').forEach(p => p.style.display = 'none');

        // Show target panel
        const target = document.getElementById(`view-${viewName}`);
        if (target) {
            target.style.display = 'block';
            const pageTitle = target.getAttribute('data-title') || 'Dashboard';
            document.getElementById('topbar-page-title').textContent = pageTitle;
            const adminBody = document.querySelector('.admin-body');
            if (adminBody) adminBody.scrollTop = 0;
        }

        // Trigger view-specific loader
        switch (viewName) {
            case 'overview': this.loadDashboardOverview(); break;
            case 'products': this.loadProducts(); break;
            case 'categories': this.loadCategories(); break;
            case 'orders': this.loadOrders(); break;
            case 'customers': this.loadCustomers(); break;
            case 'settings': this.loadWebsiteIdentity(); break;
            case 'hero': this.loadHeroBanner(); break;
            case 'theme': this.loadThemeSettings(); break;
            case 'about': this.loadAboutUsSettings(); break;
            case 'contact': this.loadContactSettings(); break;
            case 'policies': this.loadPolicies(); break;
            case 'app-downloads': this.loadAppDownloadSettings(); break;
            case 'shipping': this.loadShippingManagement(); break;
            case 'payments': this.loadPaymentSettings(); break;
            case 'upi': this.loadUPISettings(); break;
            case 'razorpay': this.loadRazorpaySettings(); break;
            case 'finance': this.loadFinancials(); break;
            case 'account': this.loadAccountSettings(); break;
        }
    },

    async loadCategoriesCache() {
        try {
            const res = await fetch(`${API_ADMIN}/categories`);
            const data = await res.json();
            if (data.success) {
                this.allCategories = data.categories;
            }
        } catch (e) {
            console.error(e);
        }
    },

    async logout() {
        try {
            await fetch(`${API_ADMIN}/auth/logout`, { method: 'POST' });
            window.location.href = '/admin/login';
        } catch (e) {
            window.location.href = '/admin/login';
        }
    },

    // ---------------------------------------------------------
    // 1. DASHBOARD OVERVIEW
    // ---------------------------------------------------------
    async loadDashboardOverview(range = 'this_month') {
        try {
            const res = await fetch(`${API_ADMIN}/dashboard/stats?range=${range}`);
            const data = await res.json();
            if (!data.success) return;

            // Financial KPIs
            document.getElementById('kpi-revenue').textContent = formatINR(data.financials.total_revenue);
            document.getElementById('kpi-gross-profit').textContent = formatINR(data.financials.gross_profit);
            document.getElementById('kpi-net-profit').textContent = formatINR(data.financials.net_profit);
            document.getElementById('kpi-expenses').textContent = formatINR(data.financials.total_expenses);

            // Order Statuses
            document.getElementById('kpi-orders-total').textContent = data.orders.total;
            document.getElementById('kpi-orders-pending').textContent = data.orders.pending;
            document.getElementById('kpi-orders-processing').textContent = data.orders.processing;
            document.getElementById('kpi-orders-delivered').textContent = data.orders.delivered;
            document.getElementById('kpi-orders-cancelled').textContent = data.orders.cancelled;

            // Catalogue Counts
            const prodCountEl = document.getElementById('kpi-total-products');
            if (prodCountEl) prodCountEl.textContent = data.catalogue.total_products;
            const custCountEl = document.getElementById('kpi-total-customers');
            if (custCountEl) custCountEl.textContent = data.catalogue.total_customers;
            const lowStockEl = document.getElementById('kpi-low-stock-count');
            if (lowStockEl) lowStockEl.textContent = data.catalogue.low_stock_count;

            // Payment Methods Breakdown Table
            const payWrap = document.getElementById('dash-payment-breakdown');
            if (payWrap) {
                payWrap.innerHTML = data.payment_breakdown.map(p => `
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--border-subtle);">
                        <div>
                            <span style="font-weight: 700; font-size: 0.875rem;">${p.payment_method}</span>
                            <span style="font-size: 0.75rem; color: var(--text-muted); margin-left: 8px;">(${p.count} orders)</span>
                        </div>
                        <span style="font-weight: 800; font-size: 0.9375rem;">${formatINR(p.total)}</span>
                    </div>
                `).join('') || '<p style="color: var(--text-muted); padding: 12px 0;">No transactions recorded.</p>';
            }

            // Best-selling products
            const bestWrap = document.getElementById('dash-bestsellers-list');
            if (bestWrap) {
                bestWrap.innerHTML = data.bestsellers.map(b => `
                    <div style="display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border-subtle);">
                        <img src="${b.image_url}" class="table-thumb" onerror="handleImgError(this)">
                        <div style="flex: 1;">
                            <div style="font-weight: 700; font-size: 0.875rem;">${b.product_name}</div>
                            <div style="font-size: 0.75rem; color: var(--text-muted);">${b.units_sold} units sold</div>
                        </div>
                        <div style="font-weight: 700; font-size: 0.875rem;">${formatINR(b.revenue_generated)}</div>
                    </div>
                `).join('') || '<p style="color: var(--text-muted); padding: 12px 0;">No sales data.</p>';
            }

            // Recent Orders
            const recentTable = document.getElementById('dash-recent-orders-table');
            if (recentTable) {
                recentTable.innerHTML = data.recent_orders.map(o => `
                    <tr>
                        <td style="font-weight: 700;">#ORD-${o.order_id.toString().padStart(5, '0')}</td>
                        <td>${o.customer_name}</td>
                        <td>${o.order_date}</td>
                        <td><span class="badge-status status-${o.order_status.toLowerCase()}">${o.order_status}</span></td>
                        <td>${o.payment_method} (${o.payment_status || 'Pending'})</td>
                        <td style="font-weight: 700;">${formatINR(o.total_amount)}</td>
                        <td>
                            <button type="button" class="btn-adm btn-adm-sm btn-adm-outline" onclick="AdminApp.viewOrderModal(${o.order_id})">View</button>
                        </td>
                    </tr>
                `).join('');
            }

        } catch (e) {
            console.error('Error loading dashboard stats:', e);
        }
    },

    // ---------------------------------------------------------
    // 2. PRODUCT MANAGEMENT
    // ---------------------------------------------------------
    async loadProducts(page = 1) {
        const q = (document.getElementById('prod-search-input') || {}).value || '';
        const cat = (document.getElementById('prod-cat-filter') || {}).value || '';
        const stock = (document.getElementById('prod-stock-filter') || {}).value || '';

        try {
            const res = await fetch(`${API_ADMIN}/products?page=${page}&q=${encodeURIComponent(q)}&category_id=${cat}&in_stock=${stock}`);
            const data = await res.json();
            if (!data.success) return;

            const tbody = document.getElementById('products-table-body');
            tbody.innerHTML = data.products.map(p => {
                const stockBadge = p.stock_quantity > 5 
                    ? `<span class="badge-status status-confirmed">${p.stock_quantity} In Stock</span>`
                    : (p.stock_quantity > 0 ? `<span class="badge-status status-pending">${p.stock_quantity} Low Stock</span>` : `<span class="badge-status status-outofstock">Out of Stock</span>`);

                return `
                    <tr>
                        <td style="font-weight: 700;">#${p.product_id}</td>
                        <td>
                            <div style="display: flex; align-items: center; gap: 12px;">
                                <img src="${p.image_url}" class="table-thumb" onerror="handleImgError(this)">
                                <div>
                                    <div style="font-weight: 700; font-size: 0.875rem;">${p.product_name}</div>
                                    <span style="font-size: 0.75rem; color: var(--text-muted);">${p.category_name || 'Furniture'}</span>
                                </div>
                            </div>
                        </td>
                        <td style="font-weight: 700;">${formatINR(p.price)}</td>
                        <td style="color: var(--text-muted);">${p.original_price ? formatINR(p.original_price) : '-'}</td>
                        <td style="color: #64748B;">${p.purchase_cost ? formatINR(p.purchase_cost) : '-'}</td>
                        <td>${stockBadge}</td>
                        <td>
                            ${p.is_featured ? '<span class="badge-status status-shipped">Featured</span> ' : ''}
                            ${p.is_bestseller ? '<span class="badge-status status-confirmed">Bestseller</span>' : ''}
                        </td>
                        <td>
                            <div style="display: flex; gap: 6px;">
                                <button type="button" class="btn-adm btn-adm-sm btn-adm-outline" onclick="AdminApp.editProductModal(${p.product_id})">Edit</button>
                                <button type="button" class="btn-adm btn-adm-sm btn-adm-danger" onclick="AdminApp.deleteProduct(${p.product_id}, '${p.product_name.replace(/'/g, "\\'")}')">Delete</button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');

            // Category filter dropdown populate
            const catSelect = document.getElementById('prod-cat-filter');
            if (catSelect && catSelect.options.length <= 1) {
                this.allCategories.forEach(c => {
                    const opt = document.createElement('option');
                    opt.value = c.category_id;
                    opt.textContent = c.category_name;
                    catSelect.appendChild(opt);
                });
            }

            // Pagination
            document.getElementById('products-total-count').textContent = `Total: ${data.total} products`;

        } catch (e) {
            console.error('Error loading products:', e);
        }
    },

    openAddProductModal() {
        document.getElementById('product-modal-title').textContent = 'Add New Furniture Product';
        document.getElementById('prod-form-id').value = '';
        document.getElementById('prod-form-name').value = '';
        document.getElementById('prod-form-desc').value = '';
        document.getElementById('prod-form-price').value = '';
        document.getElementById('prod-form-orig-price').value = '';
        document.getElementById('prod-form-cost').value = '';
        document.getElementById('prod-form-stock').value = '10';
        document.getElementById('prod-form-unit').value = 'Piece';
        document.getElementById('prod-form-img').value = '';
        document.getElementById('prod-form-sec-img').value = '';
        document.getElementById('prod-form-material').value = 'Solid Wood';
        document.getElementById('prod-form-color').value = 'Natural Wood';
        document.getElementById('prod-form-dims').value = 'Standard';
        document.getElementById('prod-form-featured').checked = false;
        document.getElementById('prod-form-bestseller').checked = false;
        document.getElementById('prod-form-new').checked = true;

        this.populateCategorySelect('prod-form-cat');
        document.getElementById('product-modal').classList.add('active');
    },

    async editProductModal(id) {
        try {
            const res = await fetch(`${API_ADMIN}/products/${id}`);
            const data = await res.json();
            if (!data.success) return;

            const p = data.product;
            document.getElementById('product-modal-title').textContent = `Edit Product #${p.product_id}`;
            document.getElementById('prod-form-id').value = p.product_id;
            document.getElementById('prod-form-name').value = p.product_name;
            document.getElementById('prod-form-desc').value = p.description || '';
            document.getElementById('prod-form-price').value = p.price;
            document.getElementById('prod-form-orig-price').value = p.original_price || '';
            document.getElementById('prod-form-cost').value = p.purchase_cost || '';
            document.getElementById('prod-form-stock').value = p.stock_quantity;
            document.getElementById('prod-form-unit').value = p.unit || 'Piece';
            document.getElementById('prod-form-img').value = p.image_url || '';
            document.getElementById('prod-form-sec-img').value = p.secondary_image_url || '';
            document.getElementById('prod-form-material').value = p.material || '';
            document.getElementById('prod-form-color').value = p.color || '';
            document.getElementById('prod-form-dims').value = p.dimensions || '';
            document.getElementById('prod-form-featured').checked = Boolean(p.is_featured);
            document.getElementById('prod-form-bestseller').checked = Boolean(p.is_bestseller);
            document.getElementById('prod-form-new').checked = Boolean(p.is_new);

            this.populateCategorySelect('prod-form-cat', p.category_id);
            document.getElementById('product-modal').classList.add('active');
        } catch (e) {
            console.error(e);
        }
    },

    populateCategorySelect(elementId, selectedId = 1) {
        const select = document.getElementById(elementId);
        if (!select) return;
        select.innerHTML = this.allCategories.map(c => `
            <option value="${c.category_id}" ${c.category_id === selectedId ? 'selected' : ''}>${c.category_name}</option>
        `).join('');
    },

    async saveProductForm(e) {
        e.preventDefault();
        const id = document.getElementById('prod-form-id').value;
        const payload = {
            product_name: document.getElementById('prod-form-name').value.trim(),
            description: document.getElementById('prod-form-desc').value.trim(),
            price: document.getElementById('prod-form-price').value,
            original_price: document.getElementById('prod-form-orig-price').value,
            purchase_cost: document.getElementById('prod-form-cost').value,
            category_id: document.getElementById('prod-form-cat').value,
            stock_quantity: document.getElementById('prod-form-stock').value,
            unit: document.getElementById('prod-form-unit').value,
            image_url: document.getElementById('prod-form-img').value.trim(),
            secondary_image_url: document.getElementById('prod-form-sec-img').value.trim(),
            material: document.getElementById('prod-form-material').value.trim(),
            color: document.getElementById('prod-form-color').value.trim(),
            dimensions: document.getElementById('prod-form-dims').value.trim(),
            is_featured: document.getElementById('prod-form-featured').checked ? 1 : 0,
            is_bestseller: document.getElementById('prod-form-bestseller').checked ? 1 : 0,
            is_new: document.getElementById('prod-form-new').checked ? 1 : 0
        };

        const url = id ? `${API_ADMIN}/products/${id}` : `${API_ADMIN}/products`;
        const method = id ? 'PUT' : 'POST';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                document.getElementById('product-modal').classList.remove('active');
                this.loadProducts();
            } else {
                showAdminToast(data.error || 'Failed to save product', 'error');
            }
        } catch (err) {
            showAdminToast('Server error', 'error');
        }
    },

    async deleteProduct(id, name) {
        if (!confirm(`Are you sure you want to delete or deactivate "${name}"?`)) return;
        try {
            const res = await fetch(`${API_ADMIN}/products/${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.loadProducts();
            } else {
                showAdminToast(data.error || 'Error deleting product', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    exportProducts() {
        window.location.href = `${API_ADMIN}/products/export`;
    },

    async handleBulkCSVUpload(input) {
        if (!input.files || input.files.length === 0) return;
        const file = input.files[0];
        const formData = new FormData();
        formData.append('file', file);

        showAdminToast('Uploading and importing CSV...', 'info');
        try {
            const res = await fetch(`${API_ADMIN}/products/bulk-upload`, {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.loadProducts();
            } else {
                showAdminToast(data.error || 'Import failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error during CSV import', 'error');
        }
        input.value = '';
    },

    // ---------------------------------------------------------
    // 3. CATEGORIES MANAGEMENT
    // ---------------------------------------------------------
    async loadCategories() {
        try {
            const res = await fetch(`${API_ADMIN}/categories`);
            const data = await res.json();
            if (!data.success) return;

            this.allCategories = data.categories;
            const container = document.getElementById('categories-grid-admin');
            container.innerHTML = data.categories.map(c => `
                <div class="content-card" style="margin-bottom: 0;">
                    <div style="height: 140px; border-radius: var(--radius-sm); overflow: hidden; margin-bottom: 14px; background: #eee;">
                        <img src="${c.image_url}" style="width: 100%; height: 100%; object-fit: cover;" onerror="handleImgError(this)">
                    </div>
                    <div class="card-header-flex" style="margin-bottom: 8px;">
                        <h4 style="font-weight: 700; font-size: 1rem;">${c.category_name}</h4>
                        <span class="badge-status status-confirmed">${c.product_count} Products</span>
                    </div>
                    <p style="font-size: 0.8125rem; color: var(--text-muted); margin-bottom: 16px; height: 38px; overflow: hidden;">
                        ${c.description || 'No description'}
                    </p>
                    <div style="display: flex; gap: 8px;">
                        <button type="button" class="btn-adm btn-adm-sm btn-adm-outline" style="flex: 1;" onclick="AdminApp.editCategoryModal(${c.category_id})">Edit</button>
                        <button type="button" class="btn-adm btn-adm-sm btn-adm-danger" onclick="AdminApp.deleteCategory(${c.category_id}, '${c.category_name.replace(/'/g, "\\'")}', ${c.product_count})">Delete</button>
                    </div>
                </div>
            `).join('');
        } catch (e) {
            console.error(e);
        }
    },

    openAddCategoryModal() {
        document.getElementById('cat-modal-title').textContent = 'Add Furniture Category';
        document.getElementById('cat-form-id').value = '';
        document.getElementById('cat-form-name').value = '';
        document.getElementById('cat-form-desc').value = '';
        document.getElementById('cat-form-img').value = '';
        document.getElementById('category-modal').classList.add('active');
    },

    editCategoryModal(id) {
        const cat = this.allCategories.find(c => c.category_id === id);
        if (!cat) return;
        document.getElementById('cat-modal-title').textContent = `Edit Category: ${cat.category_name}`;
        document.getElementById('cat-form-id').value = cat.category_id;
        document.getElementById('cat-form-name').value = cat.category_name;
        document.getElementById('cat-form-desc').value = cat.description || '';
        document.getElementById('cat-form-img').value = cat.image_url || '';
        document.getElementById('category-modal').classList.add('active');
    },

    async saveCategoryForm(e) {
        e.preventDefault();
        const id = document.getElementById('cat-form-id').value;
        const payload = {
            category_name: document.getElementById('cat-form-name').value.trim(),
            description: document.getElementById('cat-form-desc').value.trim(),
            image_url: document.getElementById('cat-form-img').value.trim()
        };

        const url = id ? `${API_ADMIN}/categories/${id}` : `${API_ADMIN}/categories`;
        const method = id ? 'PUT' : 'POST';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                document.getElementById('category-modal').classList.remove('active');
                this.loadCategories();
            } else {
                showAdminToast(data.error || 'Failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    async deleteCategory(id, name, productCount) {
        if (productCount > 0) {
            const replacement = prompt(`Category "${name}" contains ${productCount} active products.\nEnter the ID of the replacement category to reassign these products to:`);
            if (!replacement) return;
            try {
                const res = await fetch(`${API_ADMIN}/categories/${id}?reassign_to=${replacement}`, { method: 'DELETE' });
                const data = await res.json();
                if (data.success) {
                    showAdminToast(data.message, 'success');
                    this.loadCategories();
                } else {
                    showAdminToast(data.error || 'Failed to delete', 'error');
                }
            } catch (e) {
                showAdminToast('Server error', 'error');
            }
        } else {
            if (!confirm(`Delete category "${name}"?`)) return;
            try {
                const res = await fetch(`${API_ADMIN}/categories/${id}`, { method: 'DELETE' });
                const data = await res.json();
                if (data.success) {
                    showAdminToast(data.message, 'success');
                    this.loadCategories();
                } else {
                    showAdminToast(data.error || 'Failed', 'error');
                }
            } catch (e) {
                showAdminToast('Server error', 'error');
            }
        }
    },

    // ---------------------------------------------------------
    // 4. ORDER MANAGEMENT
    // ---------------------------------------------------------
    async loadOrders(page = 1) {
        const status = (document.getElementById('order-status-filter') || {}).value || '';
        const q = (document.getElementById('order-search-input') || {}).value || '';

        try {
            const res = await fetch(`${API_ADMIN}/orders?page=${page}&status=${encodeURIComponent(status)}&q=${encodeURIComponent(q)}`);
            const data = await res.json();
            if (!data.success) return;

            const tbody = document.getElementById('orders-table-body');
            tbody.innerHTML = data.orders.map(o => `
                <tr>
                    <td style="font-weight: 800;">#ORD-${o.order_id.toString().padStart(5, '0')}</td>
                    <td>
                        <div style="font-weight: 700;">${o.customer_name}</div>
                        <span style="font-size: 0.75rem; color: var(--text-muted);">${o.customer_phone || ''} • ${o.customer_city || ''}</span>
                    </td>
                    <td>${o.order_date}</td>
                    <td><span class="badge-status status-${o.order_status.toLowerCase()}">${o.order_status}</span></td>
                    <td>
                        <div>${o.payment_method}</div>
                        <span style="font-size: 0.75rem; color: var(--text-muted);">${o.payment_status || 'Pending'}</span>
                    </td>
                    <td style="font-weight: 800;">${formatINR(o.total_amount)}</td>
                    <td>
                        <button type="button" class="btn-adm btn-adm-sm btn-adm-primary" onclick="AdminApp.viewOrderModal(${o.order_id})">Manage</button>
                    </td>
                </tr>
            `).join('');

            document.getElementById('orders-total-count').textContent = `Total: ${data.total} orders`;
        } catch (e) {
            console.error(e);
        }
    },

    async viewOrderModal(id) {
        try {
            const res = await fetch(`${API_ADMIN}/orders/${id}`);
            const data = await res.json();
            if (!data.success) return;

            const o = data.order;
            document.getElementById('modal-order-id-title').textContent = `Manage Order #ORD-${o.order_id.toString().padStart(5, '0')}`;
            document.getElementById('manage-order-id').value = o.order_id;
            document.getElementById('manage-order-status').value = o.order_status;
            document.getElementById('manage-payment-status').value = o.payment_status || 'Pending';

            document.getElementById('modal-order-cust-info').innerHTML = `
                <strong>${o.customer_name}</strong><br>
                Email: ${o.customer_email} | Phone: ${o.customer_phone}<br>
                Delivery Address: ${o.customer_address}, ${o.customer_city}, ${o.customer_state} - ${o.customer_pincode}
            `;

            document.getElementById('modal-order-items').innerHTML = o.items.map(it => `
                <div style="display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--border-subtle);">
                    <img src="${it.image_url}" class="table-thumb" onerror="handleImgError(this)">
                    <div style="flex: 1;">
                        <div style="font-weight: 700; font-size: 0.875rem;">${it.product_name}</div>
                        <span style="font-size: 0.75rem; color: var(--text-muted);">Qty: ${it.quantity} × ${formatINR(it.unit_price)}</span>
                    </div>
                    <div style="font-weight: 700;">${formatINR(it.total_price)}</div>
                </div>
            `).join('');

            document.getElementById('modal-order-total').textContent = formatINR(o.total_amount);
            document.getElementById('order-detail-modal').classList.add('active');
        } catch (e) {
            console.error(e);
        }
    },

    async saveOrderStatusForm(e) {
        e.preventDefault();
        const id = document.getElementById('manage-order-id').value;
        const order_status = document.getElementById('manage-order-status').value;
        const payment_status = document.getElementById('manage-payment-status').value;

        try {
            const res = await fetch(`${API_ADMIN}/orders/${id}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_status, payment_status })
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                document.getElementById('order-detail-modal').classList.remove('active');
                if (this.activeView === 'orders') this.loadOrders();
                if (this.activeView === 'overview') this.loadDashboardOverview();
            } else {
                showAdminToast(data.error || 'Failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 5. CUSTOMER MANAGEMENT
    // ---------------------------------------------------------
    async loadCustomers() {
        try {
            const res = await fetch(`${API_ADMIN}/customers`);
            const data = await res.json();
            if (!data.success) return;

            const tbody = document.getElementById('customers-table-body');
            tbody.innerHTML = data.customers.map(c => `
                <tr>
                    <td style="font-weight: 700;">#CUST-${c.customer_id}</td>
                    <td>
                        <div style="font-weight: 700;">${c.name}</div>
                        <span style="font-size: 0.75rem; color: var(--text-muted);">${c.email}</span>
                    </td>
                    <td>${c.phone}</td>
                    <td>${c.city}, ${c.state}</td>
                    <td style="font-weight: 700;">${c.total_orders} Orders</td>
                    <td style="font-weight: 800;">${formatINR(c.total_spent)}</td>
                    <td>${c.registration_date}</td>
                </tr>
            `).join('');
        } catch (e) {
            console.error(e);
        }
    },

    // ---------------------------------------------------------
    // 6. WEBSITE IDENTITY (Branding & Logo)
    // ---------------------------------------------------------
    async loadWebsiteIdentity() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/website_identity`);
            const data = await res.json();
            if (!data.success) return;

            const idn = data.data;
            document.getElementById('identity-name').value = idn.name || 'FurniCraft';
            document.getElementById('identity-tagline').value = idn.tagline || '';
            document.getElementById('identity-logo-url').value = idn.logo_url || '';
            document.getElementById('identity-logo-size').value = idn.logo_size || 38;
            this.updateLogoPreview();
        } catch (e) {
            console.error(e);
        }
    },

    updateLogoPreview() {
        const url = document.getElementById('identity-logo-url').value.trim();
        const size = document.getElementById('identity-logo-size').value;
        const prev = document.getElementById('identity-logo-preview');
        const text = document.getElementById('identity-name').value || 'FurniCraft';

        if (url) {
            prev.innerHTML = `<img src="${url}" style="height: ${size}px; object-fit: contain;">`;
        } else {
            prev.innerHTML = `
                <div style="width: ${size}px; height: ${size}px; background: var(--primary); color: #111; font-weight: 800; border-radius: 6px; display: flex; align-items: center; justify-content: center;">
                    ${text.charAt(0)}
                </div>
            `;
        }
    },

    async saveWebsiteIdentity(e) {
        e.preventDefault();
        const payload = {
            name: document.getElementById('identity-name').value.trim(),
            tagline: document.getElementById('identity-tagline').value.trim(),
            logo_url: document.getElementById('identity-logo-url').value.trim(),
            logo_size: parseInt(document.getElementById('identity-logo-size').value, 10) || 38
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/website_identity`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast(data.message, 'success');
            else showAdminToast(data.error || 'Failed to save', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 7. HERO BANNER MANAGEMENT (IMAGE & MP4 VIDEO)
    // ---------------------------------------------------------
    async loadHeroBanner() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/hero_banner`);
            const data = await res.json();
            if (!data.success) return;

            const h = data.data;
            document.getElementById('hero-heading').value = h.heading || '';
            document.getElementById('hero-subheading').value = h.subheading || '';
            document.getElementById('hero-img-url').value = h.image_url || '';
            document.getElementById('hero-video-url').value = h.video_url || '';
            document.getElementById('hero-poster-url').value = h.poster_url || '';
            document.getElementById('hero-btn-text').value = h.btn_text || 'Shop Now';
            document.getElementById('hero-btn-link').value = h.btn_link || '/pages/products.html';
            document.getElementById('hero-enabled-toggle').checked = Boolean(h.is_enabled);
            
            const mediaType = h.media_type || 'image';
            this.switchHeroMediaType(mediaType, false);
            this.updateHeroPreview();
        } catch (e) {
            console.error(e);
        }
    },

    switchHeroMediaType(type, updatePreview = true) {
        const typeInput = document.getElementById('hero-media-type');
        if (typeInput) typeInput.value = type;

        const imgBtn = document.getElementById('hero-type-image-btn');
        const vidBtn = document.getElementById('hero-type-video-btn');
        const imgFields = document.getElementById('hero-image-fields');
        const vidFields = document.getElementById('hero-video-fields');

        if (type === 'video') {
            if (vidBtn) vidBtn.classList.add('active');
            if (imgBtn) imgBtn.classList.remove('active');
            if (vidFields) vidFields.style.display = 'block';
            if (imgFields) imgFields.style.display = 'none';
        } else {
            if (imgBtn) imgBtn.classList.add('active');
            if (vidBtn) vidBtn.classList.remove('active');
            if (imgFields) imgFields.style.display = 'block';
            if (vidFields) vidFields.style.display = 'none';
        }

        if (updatePreview) this.updateHeroPreview();
    },

    updateHeroPreview() {
        const heading = document.getElementById('hero-heading')?.value;
        const sub = document.getElementById('hero-subheading')?.value;
        const btn = document.getElementById('hero-btn-text')?.value;
        const mediaType = document.getElementById('hero-media-type')?.value || 'image';
        const imgUrl = document.getElementById('hero-img-url')?.value;
        const videoUrl = document.getElementById('hero-video-url')?.value;
        const posterUrl = document.getElementById('hero-poster-url')?.value;

        const prevTitle = document.getElementById('hero-prev-title');
        const prevSub = document.getElementById('hero-prev-sub');
        const prevBtn = document.getElementById('hero-prev-btn');
        const prevImg = document.getElementById('hero-prev-img');
        const prevVideo = document.getElementById('hero-prev-video');
        const badge = document.getElementById('hero-preview-badge');

        if (prevTitle) prevTitle.textContent = heading || 'Make Your Space Feel Like Home';
        if (prevSub) prevSub.textContent = sub || 'Discover beautifully designed furniture.';
        if (prevBtn) prevBtn.textContent = btn || 'Shop Now';

        if (mediaType === 'video') {
            if (badge) {
                badge.textContent = 'Video Mode (MP4)';
                badge.className = 'badge-status status-processing';
            }
            if (prevImg) prevImg.style.display = 'none';
            if (prevVideo) {
                prevVideo.style.display = 'block';
                if (videoUrl) {
                    prevVideo.src = videoUrl;
                    if (posterUrl) prevVideo.poster = posterUrl;
                    prevVideo.load();
                }
            }
        } else {
            if (badge) {
                badge.textContent = 'Image Mode';
                badge.className = 'badge-status status-confirmed';
            }
            if (prevVideo) {
                prevVideo.style.display = 'none';
                prevVideo.pause();
            }
            if (prevImg) {
                prevImg.style.display = 'block';
                if (imgUrl) prevImg.src = imgUrl;
            }
        }
    },

    async saveHeroBanner(e) {
        if (e && e.preventDefault) e.preventDefault();
        const payload = {
            heading: document.getElementById('hero-heading').value.trim(),
            subheading: document.getElementById('hero-subheading').value.trim(),
            media_type: document.getElementById('hero-media-type')?.value || 'image',
            image_url: document.getElementById('hero-img-url').value.trim(),
            video_url: document.getElementById('hero-video-url').value.trim(),
            poster_url: document.getElementById('hero-poster-url').value.trim(),
            btn_text: document.getElementById('hero-btn-text').value.trim(),
            btn_link: document.getElementById('hero-btn-link').value.trim(),
            is_enabled: document.getElementById('hero-enabled-toggle').checked
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/hero_banner`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast('Hero banner settings saved successfully!', 'success');
                this.updateHeroPreview();
            } else {
                showAdminToast(data.error || 'Failed to save', 'error');
            }
        } catch (e) {
            showAdminToast('Server error while saving hero banner', 'error');
        }
    },

    // ---------------------------------------------------------
    // 8. GLOBAL THEME CUSTOMIZER
    // ---------------------------------------------------------
    async loadThemeSettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/theme_colors`);
            const data = await res.json();
            if (!data.success) return;

            const t = data.data;
            document.getElementById('theme-primary-yellow').value = t.primary_yellow || '#F4C542';
            document.getElementById('theme-yellow-hover').value = t.primary_yellow_hover || '#E5B42F';
            document.getElementById('theme-bg-primary').value = t.bg_primary || '#FFFFFF';
            document.getElementById('theme-bg-secondary').value = t.bg_secondary || '#F7F7F5';
            document.getElementById('theme-text-primary').value = t.text_primary || '#262626';
            this.updateThemeLivePreview();
        } catch (e) {
            console.error(e);
        }
    },

    updateThemeLivePreview() {
        const prim = document.getElementById('theme-primary-yellow').value;
        const bg = document.getElementById('theme-bg-primary').value;
        const secBg = document.getElementById('theme-bg-secondary').value;
        const text = document.getElementById('theme-text-primary').value;

        const box = document.getElementById('theme-preview-card');
        if (box) {
            box.style.backgroundColor = bg;
            box.style.color = text;
            const btn = box.querySelector('.sample-btn');
            if (btn) {
                btn.style.backgroundColor = prim;
                btn.style.borderColor = prim;
            }
            const secBox = box.querySelector('.sample-sec-box');
            if (secBox) {
                secBox.style.backgroundColor = secBg;
            }
        }
    },

    async saveThemeSettings(e) {
        e.preventDefault();
        const payload = {
            primary_yellow: document.getElementById('theme-primary-yellow').value,
            primary_yellow_hover: document.getElementById('theme-yellow-hover').value,
            bg_primary: document.getElementById('theme-bg-primary').value,
            bg_secondary: document.getElementById('theme-bg-secondary').value,
            text_primary: document.getElementById('theme-text-primary').value,
            bg_cream: '#FFF9E8',
            text_secondary: '#6B7280',
            border_light: '#E5E7EB',
            bg_card: '#FFFFFF'
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/theme_colors`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast('Theme colors saved and applied globally!', 'success');
            else showAdminToast(data.error || 'Failed', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    async resetThemeToDefault() {
        if (!confirm('Reset website theme to signature FurniCraft warm yellow & white?')) return;
        try {
            const res = await fetch(`${API_ADMIN}/settings/theme/reset`, { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.loadThemeSettings();
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 9. ABOUT US MANAGEMENT
    // ---------------------------------------------------------
    async loadAboutUsSettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/about_us`);
            const data = await res.json();
            if (!data.success) return;

            const a = data.data;
            document.getElementById('about-heading').value = a.heading || '';
            document.getElementById('about-tagline').value = a.tagline || '';
            document.getElementById('about-intro').value = a.intro || '';
            document.getElementById('about-story').value = a.story || '';
            document.getElementById('about-mission').value = a.mission || '';
            document.getElementById('about-vision').value = a.vision || '';
            document.getElementById('about-img-url').value = a.image_url || '';
        } catch (e) {
            console.error(e);
        }
    },

    async saveAboutUsSettings(e) {
        e.preventDefault();
        const payload = {
            heading: document.getElementById('about-heading').value.trim(),
            tagline: document.getElementById('about-tagline').value.trim(),
            intro: document.getElementById('about-intro').value.trim(),
            story: document.getElementById('about-story').value.trim(),
            mission: document.getElementById('about-mission').value.trim(),
            vision: document.getElementById('about-vision').value.trim(),
            image_url: document.getElementById('about-img-url').value.trim()
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/about_us`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast('About Us content saved!', 'success');
            else showAdminToast(data.error || 'Failed', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 9B. CONTACT DETAILS & ANNOUNCEMENT HEADER
    // ---------------------------------------------------------
    async loadContactSettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/contact_settings`);
            const data = await res.json();
            if (!data.success) return;

            const c = data.data || {};
            document.getElementById('contact-announcement-text').value = c.announcement_text || '✨ Enjoy Free Delivery across India on all orders above ₹15,000!';
            document.getElementById('contact-care-phone').value = c.customer_care_phone || '1800-200-FURNI';
            document.getElementById('contact-top-link-text').value = c.top_link_text || 'Showrooms';
            document.getElementById('contact-top-link-url').value = c.top_link_url || '/pages/about.html';
            document.getElementById('contact-announcement-toggle').checked = c.is_announcement_enabled !== false;

            document.getElementById('contact-footer-desc').value = c.footer_desc || 'Elevating Indian living spaces through timeless furniture craftsmanship, solid hardwoods, and functional minimalist aesthetics.';
            document.getElementById('contact-address').value = c.address || 'Ground Floor Showroom & Warehouse Yard, Baner Road, Pune, Maharashtra 411045';
            document.getElementById('contact-support-phone').value = c.support_phone || '+91 98765 43210';
            document.getElementById('contact-support-email').value = c.support_email || 'support@furnicraft.in';

            document.getElementById('contact-instagram').value = c.instagram_url || '';
            document.getElementById('contact-facebook').value = c.facebook_url || '';
            document.getElementById('contact-whatsapp').value = c.whatsapp_number || '';

            this.updateContactPreview();
        } catch (e) {
            console.error('Error loading contact settings:', e);
        }
    },

    updateContactPreview() {
        const text = document.getElementById('contact-announcement-text').value;
        const care = document.getElementById('contact-care-phone').value;
        const link = document.getElementById('contact-top-link-text').value;
        const desc = document.getElementById('contact-footer-desc').value;
        const addr = document.getElementById('contact-address').value;
        const phone = document.getElementById('contact-support-phone').value;
        const email = document.getElementById('contact-support-email').value;

        const prevText = document.getElementById('prev-announcement-text');
        const prevCare = document.getElementById('prev-care-phone');
        const prevLink = document.getElementById('prev-top-link');
        const prevDesc = document.getElementById('prev-footer-desc');
        const prevAddr = document.getElementById('prev-address');
        const prevPhone = document.getElementById('prev-support-phone');
        const prevEmail = document.getElementById('prev-support-email');

        if (prevText) prevText.textContent = text || 'Enjoy Free Delivery across India!';
        if (prevCare) prevCare.textContent = `📞 ${care || '1800-200-FURNI'}`;
        if (prevLink) prevLink.textContent = link || 'Showrooms';
        if (prevDesc) prevDesc.textContent = desc || 'Elevating Indian living spaces.';
        if (prevAddr) prevAddr.textContent = addr || 'Ground Floor Showroom & Warehouse Yard';
        if (prevPhone) prevPhone.textContent = phone || '+91 98765 43210';
        if (prevEmail) prevEmail.textContent = email || 'support@furnicraft.in';
    },

    async saveContactSettings(e) {
        e.preventDefault();
        const payload = {
            announcement_text: document.getElementById('contact-announcement-text').value.trim(),
            customer_care_phone: document.getElementById('contact-care-phone').value.trim(),
            top_link_text: document.getElementById('contact-top-link-text').value.trim(),
            top_link_url: document.getElementById('contact-top-link-url').value.trim(),
            is_announcement_enabled: document.getElementById('contact-announcement-toggle').checked,

            footer_desc: document.getElementById('contact-footer-desc').value.trim(),
            address: document.getElementById('contact-address').value.trim(),
            support_phone: document.getElementById('contact-support-phone').value.trim(),
            support_email: document.getElementById('contact-support-email').value.trim(),

            instagram_url: document.getElementById('contact-instagram').value.trim(),
            facebook_url: document.getElementById('contact-facebook').value.trim(),
            whatsapp_number: document.getElementById('contact-whatsapp').value.trim()
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/contact_settings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast('Contact, address and announcement settings saved globally!', 'success');
            } else {
                showAdminToast(data.error || 'Failed to save settings', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 10. SHIPPING MANAGEMENT (36 States & UTs)
    // ---------------------------------------------------------
    async loadShippingManagement() {
        try {
            const res = await fetch(`${API_ADMIN}/shipping`);
            const data = await res.json();
            if (!data.success) return;

            const tbody = document.getElementById('shipping-table-body');
            tbody.innerHTML = data.rates.map(r => `
                <tr>
                    <td style="font-weight: 700;">${r.state_name}</td>
                    <td style="font-weight: 700;">${formatINR(r.shipping_charge)}</td>
                    <td>${formatINR(r.cod_charge)}</td>
                    <td>${formatINR(r.free_shipping_threshold)}</td>
                    <td>
                        <span class="badge-status ${r.is_enabled ? 'status-confirmed' : 'status-cancelled'}">
                            ${r.is_enabled ? 'Delivery Active' : 'Delivery Disabled'}
                        </span>
                    </td>
                    <td>
                        <button type="button" class="btn-adm btn-adm-sm btn-adm-outline" onclick="AdminApp.editShippingModal(${r.rate_id}, '${r.state_name}', ${r.shipping_charge}, ${r.cod_charge}, ${r.free_shipping_threshold}, ${r.is_enabled})">Edit Rate</button>
                    </td>
                </tr>
            `).join('');
        } catch (e) {
            console.error(e);
        }
    },

    editShippingModal(id, name, charge, cod, thresh, enabled) {
        document.getElementById('ship-modal-title').textContent = `Edit Shipping: ${name}`;
        document.getElementById('ship-rate-id').value = id;
        document.getElementById('ship-charge-input').value = charge;
        document.getElementById('ship-cod-input').value = cod;
        document.getElementById('ship-thresh-input').value = thresh;
        document.getElementById('ship-enabled-toggle').checked = Boolean(enabled);
        document.getElementById('shipping-modal').classList.add('active');
    },

    async saveShippingForm(e) {
        e.preventDefault();
        const id = document.getElementById('ship-rate-id').value;
        const payload = {
            shipping_charge: document.getElementById('ship-charge-input').value,
            cod_charge: document.getElementById('ship-cod-input').value,
            free_shipping_threshold: document.getElementById('ship-thresh-input').value,
            is_enabled: document.getElementById('ship-enabled-toggle').checked ? 1 : 0
        };

        try {
            const res = await fetch(`${API_ADMIN}/shipping/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                document.getElementById('shipping-modal').classList.remove('active');
                this.loadShippingManagement();
            } else {
                showAdminToast(data.error || 'Failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    async bulkUpdateShippingRules() {
        const charge = prompt('Set Universal Shipping Charge for ALL States (in ₹):', '999');
        if (charge === null) return;
        const thresh = prompt('Set Universal Free Shipping Threshold for ALL States (in ₹):', '15000');
        if (thresh === null) return;

        try {
            const res = await fetch(`${API_ADMIN}/shipping/bulk-update`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ shipping_charge: charge, free_shipping_threshold: thresh })
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.loadShippingManagement();
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 11. PAYMENT SETTINGS & GATEWAYS
    // ---------------------------------------------------------
    async loadPaymentSettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/payment_methods`);
            const data = await res.json();
            if (!data.success) return;

            const p = data.data;
            document.getElementById('pay-upi-enabled').checked = Boolean((p.upi || {}).is_enabled);
            document.getElementById('pay-cards-enabled').checked = Boolean((p.cards || {}).is_enabled);
            document.getElementById('pay-netbanking-enabled').checked = Boolean((p.netbanking || {}).is_enabled);
            document.getElementById('pay-cod-enabled').checked = Boolean((p.cod || {}).is_enabled);
            document.getElementById('pay-razorpay-enabled').checked = Boolean((p.razorpay || {}).is_enabled);
            const advanceInput = document.getElementById('pay-cod-advance');
            if (advanceInput) {
                const pct = Number((p.cod || {}).advance_percent);
                advanceInput.value = Number.isFinite(pct) ? pct : 10;
            }
            document.getElementById('pay-default-method').value = p.upi?.is_default ? 'UPI' : (p.razorpay?.is_default ? 'Razorpay' : (p.cards?.is_default ? 'Credit Card' : 'Cash'));
        } catch (e) {
            console.error(e);
        }
    },

    async savePaymentSettings(e) {
        e.preventDefault();
        const def = document.getElementById('pay-default-method').value;
        const payload = {
            upi: { is_enabled: document.getElementById('pay-upi-enabled').checked, is_default: def === 'UPI' },
            cards: { is_enabled: document.getElementById('pay-cards-enabled').checked, is_default: def === 'Credit Card' },
            netbanking: { is_enabled: document.getElementById('pay-netbanking-enabled').checked, is_default: def === 'Net Banking' },
            cod: {
                is_enabled: document.getElementById('pay-cod-enabled').checked,
                is_default: def === 'Cash',
                extra_charge: 0,
                advance_percent: Number(document.getElementById('pay-cod-advance').value || 10)
            },
            razorpay: { is_enabled: document.getElementById('pay-razorpay-enabled').checked, is_default: def === 'Razorpay' }
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/payment_methods`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast('Payment methods configuration saved!', 'success');
            else showAdminToast(data.error || 'Failed', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 12. UPI QR CODE & ID
    // ---------------------------------------------------------
    async loadUPISettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/upi_details`);
            const data = await res.json();
            if (!data.success) return;

            const u = data.data;
            document.getElementById('upi-vpa').value = u.vpa || '';
            document.getElementById('upi-name').value = u.display_name || '';
            document.getElementById('upi-instructions').value = u.instructions || '';
            document.getElementById('upi-qr-url').value = u.qr_image_url || '';
            document.getElementById('upi-enabled-toggle').checked = Boolean(u.is_enabled);
            this.updateUPIPreview();
        } catch (e) {
            console.error(e);
        }
    },

    updateUPIPreview() {
        const url = document.getElementById('upi-qr-url').value.trim();
        const vpa = document.getElementById('upi-vpa').value.trim();
        const prevImg = document.getElementById('upi-qr-preview-img');
        const vpaPrev = document.getElementById('upi-vpa-preview');

        if (url) prevImg.src = url;
        if (vpaPrev) vpaPrev.textContent = vpa || 'furnicraft@icici';
    },

    async saveUPISettings(e) {
        e.preventDefault();
        const payload = {
            vpa: document.getElementById('upi-vpa').value.trim(),
            display_name: document.getElementById('upi-name').value.trim(),
            instructions: document.getElementById('upi-instructions').value.trim(),
            qr_image_url: document.getElementById('upi-qr-url').value.trim(),
            is_enabled: document.getElementById('upi-enabled-toggle').checked
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/upi_details`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast('UPI QR and payment settings saved!', 'success');
            else showAdminToast(data.error || 'Failed', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 13. RAZORPAY INTEGRATION
    // ---------------------------------------------------------
    async loadRazorpaySettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/razorpay_config`);
            const data = await res.json();
            if (!data.success) return;

            const r = data.data;
            document.getElementById('rzp-key-id').value = r.key_id || '';
            document.getElementById('rzp-mode-toggle').value = r.test_mode ? 'test' : 'live';
            document.getElementById('rzp-enabled-toggle').checked = Boolean(r.is_enabled);
        } catch (e) {
            console.error(e);
        }
    },

    async saveRazorpaySettings(e) {
        e.preventDefault();
        const payload = {
            key_id: document.getElementById('rzp-key-id').value.trim(),
            test_mode: document.getElementById('rzp-mode-toggle').value === 'test',
            is_enabled: document.getElementById('rzp-enabled-toggle').checked
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/razorpay_config`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) showAdminToast('Razorpay gateway settings saved!', 'success');
            else showAdminToast(data.error || 'Failed', 'error');
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    async testRazorpayConnection() {
        const key_id = document.getElementById('rzp-key-id').value.trim();
        const statusBox = document.getElementById('rzp-test-result');
        statusBox.style.display = 'block';
        statusBox.textContent = 'Testing connection with Razorpay...';

        try {
            const res = await fetch(`${API_ADMIN}/razorpay/test-connection`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key_id })
            });
            const data = await res.json();
            if (data.success) {
                statusBox.style.background = '#D1FAE5';
                statusBox.style.color = '#065F46';
                statusBox.textContent = data.message;
            } else {
                statusBox.style.background = '#FEE2E2';
                statusBox.style.color = '#991B1B';
                statusBox.textContent = data.error || 'Connection failed.';
            }
        } catch (e) {
            statusBox.style.background = '#FEE2E2';
            statusBox.style.color = '#991B1B';
            statusBox.textContent = 'Server connection error.';
        }
    },

    // ---------------------------------------------------------
    // 14. FINANCIAL REPORTS & EXPENSES
    // ---------------------------------------------------------
    async loadFinancials() {
        try {
            const [ovRes, expRes] = await Promise.all([
                fetch(`${API_ADMIN}/finance/overview`),
                fetch(`${API_ADMIN}/finance/expenses`)
            ]);

            const ov = await ovRes.json();
            const exp = await expRes.json();

            if (ov.success) {
                const m = ov.metrics;
                document.getElementById('fin-sales').textContent = formatINR(m.total_sales);
                document.getElementById('fin-cogs').textContent = formatINR(m.cogs);
                document.getElementById('fin-gross').textContent = formatINR(m.gross_profit);
                const expFinEl = document.getElementById('fin-expenses');
                if (expFinEl) expFinEl.textContent = formatINR(m.operating_expenses);
                document.getElementById('fin-net').textContent = formatINR(m.net_profit);
                document.getElementById('fin-margin').textContent = `${m.profit_margin_pct}%`;
            }

            if (exp.success) {
                const tbody = document.getElementById('expenses-table-body');
                tbody.innerHTML = exp.expenses.map(e => `
                    <tr>
                        <td style="font-weight: 700;">${e.title}</td>
                        <td><span class="badge-status status-processing">${e.category}</span></td>
                        <td>${e.expense_date}</td>
                        <td>${e.description || '-'}</td>
                        <td style="font-weight: 800; color: #991B1B;">-${formatINR(e.amount)}</td>
                        <td>
                            <button type="button" class="btn-adm btn-adm-sm btn-adm-danger" onclick="AdminApp.deleteExpense(${e.expense_id})">✕</button>
                        </td>
                    </tr>
                `).join('') || '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 20px;">No operational expenses recorded.</td></tr>';
            }

        } catch (e) {
            console.error(e);
        }
    },

    openAddExpenseModal() {
        document.getElementById('expense-form-title').value = '';
        document.getElementById('expense-form-amount').value = '';
        document.getElementById('expense-form-date').value = new Date().toISOString().split('T')[0];
        document.getElementById('expense-form-desc').value = '';
        document.getElementById('expense-modal').classList.add('active');
    },

    async saveExpenseForm(e) {
        e.preventDefault();
        const payload = {
            title: document.getElementById('expense-form-title').value.trim(),
            category: document.getElementById('expense-form-category').value,
            amount: document.getElementById('expense-form-amount').value,
            expense_date: document.getElementById('expense-form-date').value,
            description: document.getElementById('expense-form-desc').value.trim()
        };

        try {
            const res = await fetch(`${API_ADMIN}/finance/expenses`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                document.getElementById('expense-modal').classList.remove('active');
                this.loadFinancials();
            } else {
                showAdminToast(data.error || 'Failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    async deleteExpense(id) {
        if (!confirm('Remove this expense entry?')) return;
        try {
            const res = await fetch(`${API_ADMIN}/finance/expenses/${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.loadFinancials();
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    downloadFinancialReport(type) {
        window.location.href = `${API_ADMIN}/finance/reports?type=${type}`;
    },

    // ---------------------------------------------------------
    // 15. ADMIN ACCOUNT SETTINGS & AUDIT LOGS
    // ---------------------------------------------------------
    async loadAccountSettings() {
        document.getElementById('acc-current-user').textContent = this.currentAdmin.username;
        document.getElementById('acc-new-user').value = this.currentAdmin.username;
        document.getElementById('acc-email').value = this.currentAdmin.email || '';
        document.getElementById('acc-curr-pass').value = '';
        document.getElementById('acc-new-pass').value = '';
        document.getElementById('acc-conf-pass').value = '';

        // Load Activity Logs
        try {
            const res = await fetch(`${API_ADMIN}/activity-logs?limit=25`);
            const data = await res.json();
            if (data.success) {
                const tbody = document.getElementById('audit-logs-table-body');
                tbody.innerHTML = data.logs.map(l => `
                    <tr>
                        <td style="font-weight: 700;">#${l.log_id}</td>
                        <td>${l.created_at}</td>
                        <td><span class="badge-status status-confirmed">${l.action}</span></td>
                        <td>${l.details || '-'}</td>
                        <td style="color: var(--text-muted); font-size: 0.75rem;">${l.ip_address}</td>
                    </tr>
                `).join('') || '<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No activity recorded.</td></tr>';
            }
        } catch (e) {
            console.error(e);
        }
    },

    async saveAccountCredentials(e) {
        e.preventDefault();
        const payload = {
            current_password: document.getElementById('acc-curr-pass').value.trim(),
            new_username: document.getElementById('acc-new-user').value.trim(),
            email: document.getElementById('acc-email').value.trim(),
            new_password: document.getElementById('acc-new-pass').value.trim(),
            confirm_password: document.getElementById('acc-conf-pass').value.trim()
        };

        try {
            const res = await fetch(`${API_ADMIN}/auth/account`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(data.message, 'success');
                this.currentAdmin = data.admin;
                document.getElementById('acc-curr-pass').value = '';
                document.getElementById('acc-new-pass').value = '';
                document.getElementById('acc-conf-pass').value = '';
                this.loadAccountSettings();
            } else {
                showAdminToast(data.error || 'Failed', 'error');
            }
        } catch (e) {
            showAdminToast('Server error', 'error');
        }
    },

    // ---------------------------------------------------------
    // 16. GENERIC IMAGE UPLOAD HELPER
    // ---------------------------------------------------------
    async triggerUpload(folder, targetInputId, callback = null) {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/png, image/jpeg, image/jpg, image/webp';

        fileInput.onchange = async () => {
            if (!fileInput.files || fileInput.files.length === 0) return;
            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            formData.append('folder', folder);

            showAdminToast('Uploading media to persistent storage...', 'info');
            try {
                const res = await fetch(`${API_ADMIN}/upload`, {
                    method: 'POST',
                    body: formData
                });
                const data = await res.json();
                if (data.success) {
                    showAdminToast('Image uploaded successfully!', 'success');
                    const inp = document.getElementById(targetInputId);
                    if (inp) inp.value = data.url;
                    if (typeof callback === 'function') callback(data.url);
                } else {
                    showAdminToast(data.error || 'Upload failed', 'error');
                }
            } catch (e) {
                showAdminToast('Upload connection error', 'error');
            }
        };

        fileInput.click();
    },

    async triggerVideoUpload(targetInputId, callback = null) {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'video/mp4';

        fileInput.onchange = async () => {
            if (!fileInput.files || fileInput.files.length === 0) return;
            const file = fileInput.files[0];

            if (file.size > 50 * 1024 * 1024) {
                showAdminToast('Video file exceeds 50MB limit. Please choose an optimized MP4 video.', 'error');
                return;
            }

            const formData = new FormData();
            formData.append('file', file);
            formData.append('folder', 'videos');

            showAdminToast(`Uploading MP4 video (${(file.size / (1024 * 1024)).toFixed(1)}MB)... Please wait.`, 'info');
            try {
                const res = await fetch(`${API_ADMIN}/upload`, {
                    method: 'POST',
                    body: formData
                });
                const data = await res.json();
                if (data.success) {
                    showAdminToast('MP4 Video uploaded successfully!', 'success');
                    const inp = document.getElementById(targetInputId);
                    if (inp) inp.value = data.url;
                    if (typeof callback === 'function') callback(data.url);
                } else {
                    showAdminToast(data.error || 'Video upload failed', 'error');
                }
            } catch (e) {
                showAdminToast('Network error during video upload', 'error');
            }
        };

        fileInput.click();
    },

    // ---------------------------------------------------------
    // 17. POLICY MANAGEMENT SYSTEM (5 POLICIES)
    // ---------------------------------------------------------
    policiesList: [],
    currentPolicyKey: 'store-policy',

    async loadPolicies() {
        try {
            const res = await fetch(`${API_ADMIN}/policies`);
            const data = await res.json();
            if (data.success && data.policies) {
                this.policiesList = data.policies;
                this.renderPoliciesSelector();
                const selected = this.policiesList.find(p => p.policy_key === this.currentPolicyKey) || this.policiesList[0];
                if (selected) {
                    this.selectPolicy(selected.policy_key);
                }
            }
        } catch (e) {
            console.error('Error loading policies:', e);
            showAdminToast('Failed to load policies', 'error');
        }
    },

    renderPoliciesSelector() {
        const container = document.getElementById('policies-selector-list');
        if (!container) return;

        const iconMap = {
            'store-policy': '🏪',
            'terms-of-service': '📑',
            'refund-policy': '💳',
            'shipping-policy': '🚚',
            'privacy-policy': '🔒'
        };

        container.innerHTML = this.policiesList.map(p => {
            const isActive = p.policy_key === this.currentPolicyKey;
            const icon = iconMap[p.policy_key] || '📜';
            const statusBadge = p.is_published 
                ? '<span style="font-size: 0.6875rem; color: #059669; font-weight: 700;">● Published</span>' 
                : '<span style="font-size: 0.6875rem; color: #DC2626; font-weight: 700;">○ Draft</span>';

            return `
                <div class="policy-card-item ${isActive ? 'active' : ''}" 
                     onclick="AdminApp.selectPolicy('${p.policy_key}')"
                     id="policy-tab-${p.policy_key}"
                     style="padding: 12px 14px; border-radius: 8px; border: 1px solid ${isActive ? 'var(--primary)' : 'var(--border)'}; background: ${isActive ? '#FFF9E8' : '#FFFFFF'}; cursor: pointer; transition: all 0.2s;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                        <span style="font-weight: 700; font-size: 0.875rem; color: var(--text-dark);">${icon} ${p.title}</span>
                        ${statusBadge}
                    </div>
                    <div style="font-size: 0.75rem; color: var(--text-muted); display: flex; justify-content: space-between;">
                        <code>/${p.policy_key}</code>
                        <span>${p.updated_at ? p.updated_at.split(' ')[0] : 'Recent'}</span>
                    </div>
                </div>
            `;
        }).join('');
    },

    async selectPolicy(policyKey) {
        this.currentPolicyKey = policyKey;
        this.renderPoliciesSelector();

        try {
            const res = await fetch(`${API_ADMIN}/policies/${encodeURIComponent(policyKey)}`);
            const data = await res.json();
            if (data.success && data.policy) {
                const p = data.policy;
                document.getElementById('policy-form-key').value = p.policy_key;
                document.getElementById('policy-form-title').value = p.title;
                document.getElementById('policy-form-published').checked = Boolean(p.is_published);
                
                const editor = document.getElementById('policy-editor-content');
                if (editor) editor.innerHTML = p.content_html || '<p>Write your policy content here...</p>';

                document.getElementById('policy-editor-key-badge').textContent = `/${p.policy_key}`;
                document.getElementById('policy-editor-heading-display').textContent = `${p.title} Editor`;
                document.getElementById('policy-editor-updated-text').textContent = `Last Updated: ${p.updated_at || 'Recently'}`;
                
                const liveLinkBtn = document.getElementById('policy-live-link-btn');
                if (liveLinkBtn) liveLinkBtn.href = `/${p.policy_key}`;
            }
        } catch (e) {
            console.error('Error fetching policy details:', e);
            showAdminToast('Could not fetch policy content', 'error');
        }
    },

    formatDoc(cmd, val = null) {
        document.getElementById('policy-editor-content').focus();
        if (cmd === 'createLink') {
            const url = prompt('Enter link URL (e.g. https://... or mailto:...):', 'https://');
            if (url) document.execCommand('createLink', false, url);
        } else {
            document.execCommand(cmd, false, val);
        }
    },

    insertPolicyNotice() {
        const editor = document.getElementById('policy-editor-content');
        editor.focus();
        const noticeHtml = `<p class="policy-notice"><strong>Notice:</strong> Add your important policy notice or operational clarification here.</p><p></p>`;
        document.execCommand('insertHTML', false, noticeHtml);
    },

    previewPolicyModal() {
        const title = document.getElementById('policy-form-title').value.trim() || 'Policy Preview';
        const content = document.getElementById('policy-editor-content').innerHTML;

        document.getElementById('modal-policy-title').textContent = title;
        document.getElementById('modal-policy-body').innerHTML = content;
        
        const modal = document.getElementById('policy-preview-modal');
        if (modal) modal.style.display = 'flex';
    },

    closePolicyPreviewModal() {
        const modal = document.getElementById('policy-preview-modal');
        if (modal) modal.style.display = 'none';
    },

    async saveCurrentPolicy() {
        const key = document.getElementById('policy-form-key').value.trim();
        const title = document.getElementById('policy-form-title').value.trim();
        const isPublished = document.getElementById('policy-form-published').checked;
        const contentHtml = document.getElementById('policy-editor-content').innerHTML;

        if (!title) {
            showAdminToast('Policy Title is required.', 'error');
            return;
        }

        const payload = {
            title: title,
            content_html: contentHtml,
            is_published: isPublished
        };

        try {
            const res = await fetch(`${API_ADMIN}/policies/${encodeURIComponent(key)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast(`'${title}' updated & published successfully!`, 'success');
                const idx = this.policiesList.findIndex(p => p.policy_key === key);
                if (idx !== -1) {
                    this.policiesList[idx].title = title;
                    this.policiesList[idx].is_published = isPublished ? 1 : 0;
                    this.policiesList[idx].updated_at = 'Just now';
                }
                this.renderPoliciesSelector();
                document.getElementById('policy-editor-updated-text').textContent = 'Last Updated: Just now';
            } else {
                showAdminToast(data.error || 'Failed to update policy', 'error');
            }
        } catch (e) {
            console.error(e);
            showAdminToast('Server error while saving policy', 'error');
        }
    },

    // ---------------------------------------------------------
    // 18. MOBILE APP DOWNLOAD SETTINGS
    // ---------------------------------------------------------
    async loadAppDownloadSettings() {
        try {
            const res = await fetch(`${API_ADMIN}/settings/app_download_settings`);
            const data = await res.json();
            if (data.success && data.data) {
                const s = data.data;
                document.getElementById('app-section-title').value = s.section_title || 'Experience FurniCraft On Mobile';
                document.getElementById('app-section-desc').value = s.section_subtitle || s.section_desc || 'Shop curated collections and track live deliveries on iOS and Android.';
                document.getElementById('app-google-play-url').value = s.google_play_url || '';
                document.getElementById('app-google-play-enabled').checked = Boolean(s.google_play_enabled);
                document.getElementById('app-apple-store-url').value = s.apple_store_url || '';
                document.getElementById('app-apple-store-enabled').checked = Boolean(s.apple_store_enabled);
                this.updateAppDownloadPreview();
            }
        } catch (e) {
            console.error('Error loading app download settings:', e);
        }
    },

    updateAppDownloadPreview() {
        const title = document.getElementById('app-section-title')?.value || 'Experience FurniCraft On Mobile';
        const desc = document.getElementById('app-section-desc')?.value || 'Shop curated collections and track live deliveries on iOS and Android.';
        const playUrl = document.getElementById('app-google-play-url')?.value || '';
        const playEnabled = document.getElementById('app-google-play-enabled')?.checked;
        const appleUrl = document.getElementById('app-apple-store-url')?.value || '';
        const appleEnabled = document.getElementById('app-apple-store-enabled')?.checked;

        const prevTitle = document.getElementById('prev-app-title');
        const prevDesc = document.getElementById('prev-app-desc');
        const badgesWrap = document.getElementById('prev-app-badges-wrap');
        const warning = document.getElementById('prev-app-warning');

        if (prevTitle) prevTitle.textContent = title;
        if (prevDesc) prevDesc.textContent = desc;

        let badgesHtml = '';
        if (playEnabled) {
            badgesHtml += `
                <div style="display: inline-flex; align-items: center; gap: 8px; background: #000; border: 1px solid #475569; border-radius: 6px; padding: 6px 14px; font-size: 0.75rem; color: #FFF;">
                    <span style="font-size: 1.1rem;">▶</span>
                    <span><strong>Google Play</strong><br><small style="color: #94A3B8;">${playUrl ? 'Link active' : 'No link'}</small></span>
                </div>
            `;
        }
        if (appleEnabled) {
            badgesHtml += `
                <div style="display: inline-flex; align-items: center; gap: 8px; background: #000; border: 1px solid #475569; border-radius: 6px; padding: 6px 14px; font-size: 0.75rem; color: #FFF;">
                    <span style="font-size: 1.1rem;">🍏</span>
                    <span><strong>App Store</strong><br><small style="color: #94A3B8;">${appleUrl ? 'Link active' : 'No link'}</small></span>
                </div>
            `;
        }

        if (badgesWrap) badgesWrap.innerHTML = badgesHtml;
        if (warning) {
            warning.style.display = (!playEnabled && !appleEnabled) ? 'block' : 'none';
        }
    },

    async saveAppDownloadSettings(e) {
        if (e && e.preventDefault) e.preventDefault();

        const payload = {
            section_title: document.getElementById('app-section-title').value.trim(),
            section_subtitle: document.getElementById('app-section-desc').value.trim(),
            section_desc: document.getElementById('app-section-desc').value.trim(),
            google_play_url: document.getElementById('app-google-play-url').value.trim(),
            google_play_enabled: document.getElementById('app-google-play-enabled').checked,
            apple_store_url: document.getElementById('app-apple-store-url').value.trim(),
            apple_store_enabled: document.getElementById('app-apple-store-enabled').checked
        };

        try {
            const res = await fetch(`${API_ADMIN}/settings/app_download_settings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                showAdminToast('Mobile app download settings saved successfully!', 'success');
                this.updateAppDownloadPreview();
            } else {
                showAdminToast(data.error || 'Failed to save app settings', 'error');
            }
        } catch (e) {
            console.error(e);
            showAdminToast('Server error while saving app settings', 'error');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    AdminApp.init();
});
