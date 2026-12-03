/**
 * FURNITURE COMPANY - PRODUCTS & CATALOGUE JAVASCRIPT
 */

const ProductsPage = {
    state: {
        category: '',
        q: '',
        min_price: null,
        max_price: null,
        material: '',
        color: '',
        in_stock: false,
        sort: 'default',
        page: 1,
        limit: 12
    },

    init() {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('category')) this.state.category = urlParams.get('category');
        if (urlParams.get('q')) this.state.q = urlParams.get('q');
        if (urlParams.get('sort')) this.state.sort = urlParams.get('sort');

        this.bindEvents();
        this.loadCategoriesFilter();
        this.fetchAndRender();
    },

    bindEvents() {
        // Search
        const searchInput = document.getElementById('catalog-search');
        if (searchInput) {
            searchInput.value = this.state.q || '';
            searchInput.addEventListener('input', (e) => {
                this.state.q = e.target.value.trim();
                this.state.page = 1;
                this.fetchAndRender();
            });
        }

        // Sort Select
        const sortSelect = document.getElementById('sort-select');
        if (sortSelect) {
            sortSelect.value = this.state.sort;
            sortSelect.addEventListener('change', (e) => {
                this.state.sort = e.target.value;
                this.state.page = 1;
                this.fetchAndRender();
            });
        }

        // Price Filter Form
        const priceBtn = document.getElementById('apply-price-filter');
        if (priceBtn) {
            priceBtn.addEventListener('click', () => {
                const minInput = document.getElementById('min-price-input');
                const maxInput = document.getElementById('max-price-input');
                this.state.min_price = minInput && minInput.value ? Number(minInput.value) : null;
                this.state.max_price = maxInput && maxInput.value ? Number(maxInput.value) : null;
                this.state.page = 1;
                this.closeFilterDrawer();
                this.fetchAndRender();
            });
        }

        // Mobile Filter Drawer Toggle
        const openFilterBtn = document.getElementById('open-filter-drawer-btn');
        const closeFilterBtn = document.getElementById('close-filter-drawer-btn');
        const filterBackdrop = document.getElementById('filter-backdrop');

        if (openFilterBtn) {
            openFilterBtn.addEventListener('click', () => this.openFilterDrawer());
        }
        if (closeFilterBtn) {
            closeFilterBtn.addEventListener('click', () => this.closeFilterDrawer());
        }
        if (filterBackdrop) {
            filterBackdrop.addEventListener('click', () => this.closeFilterDrawer());
        }

        // In Stock Toggle
        const stockToggle = document.getElementById('in-stock-only');
        if (stockToggle) {
            stockToggle.addEventListener('change', (e) => {
                this.state.in_stock = e.target.checked;
                this.state.page = 1;
                this.fetchAndRender();
            });
        }

        // Reset Filters Button
        const resetBtn = document.getElementById('reset-filters-btn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                this.state = {
                    category: '',
                    q: '',
                    min_price: null,
                    max_price: null,
                    material: '',
                    color: '',
                    in_stock: false,
                    sort: 'default',
                    page: 1,
                    limit: 12
                };
                if (searchInput) searchInput.value = '';
                if (sortSelect) sortSelect.value = 'default';
                if (stockToggle) stockToggle.checked = false;
                const minInput = document.getElementById('min-price-input');
                const maxInput = document.getElementById('max-price-input');
                if (minInput) minInput.value = '';
                if (maxInput) maxInput.value = '';
                this.highlightActiveCategory('');
                this.fetchAndRender();
            });
        }
    },

    async loadCategoriesFilter() {
        const filterContainer = document.getElementById('category-filter-list');
        if (!filterContainer) return;

        try {
            const res = await fetch(`${API_BASE}/categories`);
            const data = await res.json();
            if (data.success) {
                let html = `
                    <li class="filter-item ${!this.state.category ? 'active' : ''}" data-cat="">
                        <button type="button" class="category-filter-btn" onclick="ProductsPage.selectCategory('')">
                            <span>All Categories</span>
                            <span class="count-pill">${data.categories.reduce((s, c) => s + c.product_count, 0)}</span>
                        </button>
                    </li>
                `;
                data.categories.forEach(cat => {
                    const isActive = this.state.category.toLowerCase() === cat.category_name.toLowerCase();
                    html += `
                        <li class="filter-item ${isActive ? 'active' : ''}" data-cat="${cat.category_name}">
                            <button type="button" class="category-filter-btn" onclick="ProductsPage.selectCategory('${cat.category_name}')">
                                <span>${cat.category_name}</span>
                                <span class="count-pill">${cat.product_count}</span>
                            </button>
                        </li>
                    `;
                });
                filterContainer.innerHTML = html;
            }
        } catch (e) {
            console.error('Error loading category filters:', e);
        }
    },

    openFilterDrawer() {
        const filterSidebar = document.getElementById('filter-sidebar');
        const filterBackdrop = document.getElementById('filter-backdrop');
        if (filterSidebar) filterSidebar.classList.add('filter-drawer-open');
        if (filterBackdrop) filterBackdrop.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    closeFilterDrawer() {
        const filterSidebar = document.getElementById('filter-sidebar');
        const filterBackdrop = document.getElementById('filter-backdrop');
        if (filterSidebar) filterSidebar.classList.remove('filter-drawer-open');
        if (filterBackdrop) filterBackdrop.classList.remove('open');
        document.body.style.overflow = '';
    },

    selectCategory(catName) {
        this.state.category = catName;
        this.state.page = 1;
        this.highlightActiveCategory(catName);
        this.closeFilterDrawer();
        this.fetchAndRender();
    },

    highlightActiveCategory(catName) {
        const items = document.querySelectorAll('#category-filter-list .filter-item');
        items.forEach(el => {
            if (el.getAttribute('data-cat') === catName) {
                el.classList.add('active');
            } else {
                el.classList.remove('active');
            }
        });
    },

    async fetchAndRender() {
        const grid = document.getElementById('products-grid');
        const countDisplay = document.getElementById('results-count');
        const paginationWrap = document.getElementById('pagination-wrap');

        if (grid) {
            grid.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; padding: 60px 0;">
                    <div style="display: inline-block; width: 40px; height: 40px; border: 3px solid #E5E7EB; border-top-color: #F4C542; border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
                    <p style="margin-top: 14px; color: #6B7280;">Loading authentic furniture catalogue...</p>
                </div>
            `;
        }

        const params = new URLSearchParams();
        if (this.state.category) params.set('category', this.state.category);
        if (this.state.q) params.set('q', this.state.q);
        if (this.state.min_price) params.set('min_price', this.state.min_price);
        if (this.state.max_price) params.set('max_price', this.state.max_price);
        if (this.state.material) params.set('material', this.state.material);
        if (this.state.color) params.set('color', this.state.color);
        if (this.state.in_stock) params.set('in_stock', '1');
        if (this.state.sort) params.set('sort', this.state.sort);
        params.set('page', this.state.page);
        params.set('limit', this.state.limit);

        try {
            const res = await fetch(`${API_BASE}/products?${params.toString()}`);
            const data = await res.json();

            if (!data.success || data.products.length === 0) {
                if (countDisplay) countDisplay.textContent = 'Showing 0 products';
                if (grid) {
                    grid.innerHTML = `
                        <div style="grid-column: 1/-1; text-align: center; padding: 80px 20px; background: #F9FAFB; border-radius: 12px; border: 1px dashed #D1D5DB;">
                            <div style="font-size: 3rem; margin-bottom: 12px;">🛋️</div>
                            <h3 style="font-size: 1.25rem; font-weight: 700; margin-bottom: 8px;">No matching furniture found</h3>
                            <p style="color: #6B7280; max-width: 400px; margin: 0 auto 20px;">Try adjusting your search criteria or clearing applied filters to view our full collection.</p>
                            <button class="btn btn-primary" onclick="document.getElementById('reset-filters-btn').click()">Reset Filters</button>
                        </div>
                    `;
                }
                if (paginationWrap) paginationWrap.innerHTML = '';
                return;
            }

            if (countDisplay) {
                const start = (data.page - 1) * data.limit + 1;
                const end = Math.min(data.page * data.limit, data.total);
                countDisplay.textContent = `Showing ${start}-${end} of ${data.total} products`;
            }

            if (grid) {
                grid.innerHTML = data.products.map(p => this.renderProductCard(p)).join('');
            }

            if (paginationWrap) {
                this.renderPagination(data.page, data.pages, paginationWrap);
            }

        } catch (e) {
            console.error('Fetch error:', e);
            if (grid) {
                grid.innerHTML = `<div style="grid-column: 1/-1; color: #DC2626; text-align: center; padding: 40px;">Failed to load catalogue from backend. Please verify your connection.</div>`;
            }
        }
    },

    renderProductCard(p) {
        const isWish = Wishlist.has(p.product_id);
        const originalPriceHtml = p.original_price && p.original_price > p.price
            ? `<span class="original-price">${formatPrice(p.original_price)}</span>`
            : '';
        const discountBadgeHtml = p.discount_pct > 0
            ? `<span class="badge-discount">-${p.discount_pct}%</span>`
            : '';

        return `
            <div class="product-card" data-id="${p.product_id}">
                <a href="/pages/product-details.html?id=${p.product_id}" class="product-thumb-wrap">
                    <img src="${p.image_url}" alt="${p.product_name}" onerror="handleImgError(this)" loading="lazy">
                    <div class="product-badges">
                        ${discountBadgeHtml}
                        ${p.is_bestseller ? '<span class="badge-tag">Bestseller</span>' : ''}
                        ${p.is_new ? '<span class="badge-tag" style="background: #10B981;">New</span>' : ''}
                    </div>
                </a>
                <button type="button" class="wishlist-btn ${isWish ? 'active' : ''}" 
                        onclick="ProductsPage.toggleWishlist(${JSON.stringify(p).replace(/"/g, '&quot;')}, this)" 
                        title="${isWish ? 'Remove from wishlist' : 'Add to wishlist'}">
                    ♥
                </button>
                <div class="product-info">
                    <span class="product-category">${p.category_name}</span>
                    <h3 class="product-name">
                        <a href="/pages/product-details.html?id=${p.product_id}">${p.product_name}</a>
                    </h3>
                    <div class="product-rating">
                        <span class="stars">★</span>
                        <span style="font-weight: 700;">${p.rating || '4.5'}</span>
                        <span class="review-cnt">(${p.review_count || 10})</span>
                    </div>
                    <div class="product-price-row">
                        <span class="current-price">${formatPrice(p.price)}</span>
                        ${originalPriceHtml}
                    </div>
                    <div class="product-action-row">
                        <button type="button" class="btn-add-cart" 
                                onclick="Cart.add(${JSON.stringify(p).replace(/"/g, '&quot;')})">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="9" cy="21" r="1"></circle>
                                <circle cx="20" cy="21" r="1"></circle>
                                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                            </svg>
                            Add to Cart
                        </button>
                    </div>
                </div>
            </div>
        `;
    },

    toggleWishlist(product, btn) {
        const added = Wishlist.toggle(product);
        if (btn) {
            if (added) btn.classList.add('active');
            else btn.classList.remove('active');
        }
    },

    renderPagination(current, totalPages, container) {
        if (totalPages <= 1) {
            container.innerHTML = '';
            return;
        }

        let html = '<div class="pagination">';
        if (current > 1) {
            html += `<button type="button" class="page-btn" onclick="ProductsPage.goToPage(${current - 1})">‹ Prev</button>`;
        }

        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= current - 1 && i <= current + 1)) {
                html += `<button type="button" class="page-btn ${i === current ? 'active' : ''}" onclick="ProductsPage.goToPage(${i})">${i}</button>`;
            } else if (i === current - 2 || i === current + 2) {
                html += `<span class="page-dots">...</span>`;
            }
        }

        if (current < totalPages) {
            html += `<button type="button" class="page-btn" onclick="ProductsPage.goToPage(${current + 1})">Next ›</button>`;
        }
        html += '</div>';
        container.innerHTML = html;
    },

    goToPage(page) {
        this.state.page = page;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        this.fetchAndRender();
    }
};
