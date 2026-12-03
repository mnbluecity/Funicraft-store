/**
 * FURNITURE COMPANY - MAIN CORE JAVASCRIPT
 * Handles shared state, auth, cart, wishlist, mobile navigation, toast alerts,
 * and live synchronization with Admin Settings (theme colors, branding, public config).
 */

const API_BASE = '/api';

// Currency Formatter
function formatPrice(num) {
    if (num === null || num === undefined) return '₹0';
    return '₹' + Number(num).toLocaleString('en-IN');
}

// Local Storage Keys
const CART_KEY = 'fc_cart_items';
const WISHLIST_KEY = 'fc_wishlist_items';

// Cart State Manager
const Cart = {
    get() {
        try {
            return JSON.parse(localStorage.getItem(CART_KEY)) || [];
        } catch (e) {
            return [];
        }
    },
    save(items) {
        localStorage.setItem(CART_KEY, JSON.stringify(items));
        Cart.updateBadge();
    },
    add(product, qty = 1) {
        const items = Cart.get();
        const existing = items.find(i => i.product_id === product.product_id);
        if (existing) {
            existing.quantity += qty;
        } else {
            items.push({
                product_id: product.product_id,
                product_name: product.product_name,
                price: Number(product.price),
                original_price: product.original_price ? Number(product.original_price) : null,
                image_url: product.image_url,
                category_name: product.category_name || '',
                unit: product.unit || 'Piece',
                quantity: qty
            });
        }
        Cart.save(items);
        showToast(`Added "${product.product_name}" to your cart!`, 'success');
    },
    remove(productId) {
        let items = Cart.get();
        items = items.filter(i => i.product_id !== Number(productId));
        Cart.save(items);
    },
    updateQty(productId, qty) {
        const items = Cart.get();
        const item = items.find(i => i.product_id === Number(productId));
        if (item) {
            item.quantity = Math.max(1, qty);
            Cart.save(items);
        }
    },
    clear() {
        localStorage.removeItem(CART_KEY);
        Cart.updateBadge();
    },
    count() {
        return Cart.get().reduce((sum, i) => sum + i.quantity, 0);
    },
    updateBadge() {
        const badges = document.querySelectorAll('.cart-badge');
        const count = Cart.count();
        badges.forEach(b => {
            b.textContent = count;
            b.style.display = count > 0 ? 'flex' : 'none';
        });
    }
};

// Wishlist State Manager
const Wishlist = {
    get() {
        try {
            return JSON.parse(localStorage.getItem(WISHLIST_KEY)) || [];
        } catch (e) {
            return [];
        }
    },
    save(ids) {
        localStorage.setItem(WISHLIST_KEY, JSON.stringify(ids));
        Wishlist.updateBadge();
    },
    toggle(product) {
        let list = Wishlist.get();
        const idx = list.findIndex(i => i.product_id === product.product_id);
        if (idx >= 0) {
            list.splice(idx, 1);
            Wishlist.save(list);
            showToast(`Removed "${product.product_name}" from wishlist`, 'info');
            return false;
        } else {
            list.push({
                product_id: product.product_id,
                product_name: product.product_name,
                price: Number(product.price),
                image_url: product.image_url,
                category_name: product.category_name || '',
                unit: product.unit || 'Piece'
            });
            Wishlist.save(list);
            showToast(`Added "${product.product_name}" to wishlist!`, 'success');
            return true;
        }
    },
    has(productId) {
        return Wishlist.get().some(i => i.product_id === Number(productId));
    },
    count() {
        return Wishlist.get().length;
    },
    updateBadge() {
        const badges = document.querySelectorAll('.wishlist-badge');
        const count = Wishlist.count();
        badges.forEach(b => {
            b.textContent = count;
            b.style.display = count > 0 ? 'flex' : 'none';
        });
    }
};

// Toast Notifications
function showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✓';
    if (type === 'error') icon = '✕';

    toast.innerHTML = `
        <span style="font-weight: bold; font-size: 1.1rem;">${icon}</span>
        <span style="flex: 1; font-size: 0.9rem;">${message}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

// Current User State
const Auth = {
    saveLocal(customer) {
        try {
            localStorage.setItem('fc_customer', JSON.stringify(customer));
        } catch (e) { /* ignore */ }
    },
    getLocal() {
        try {
            const raw = localStorage.getItem('fc_customer');
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    },
    clearLocal() {
        try {
            localStorage.removeItem('fc_customer');
        } catch (e) { /* ignore */ }
    },
    async restoreSession(identifier) {
        if (!identifier) return { customer: null, status: 0 };
        try {
            const loginRes = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ identifier })
            });
            const raw = await loginRes.text();
            let loginData = {};
            try { loginData = JSON.parse(raw); } catch (e) { loginData = {}; }
            if (loginData.success && loginData.customer) {
                Auth.saveLocal(loginData.customer);
                Auth.renderUserUI(loginData.customer);
                return { customer: loginData.customer, status: loginRes.status };
            }
            return { customer: null, status: loginRes.status, error: loginData.error || '' };
        } catch (e) {
            return { customer: null, status: 0, error: String(e) };
        }
    },
    async check() {
        try {
            const res = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
            const raw = await res.text();
            let data = {};
            try { data = JSON.parse(raw); } catch (e) { data = {}; }
            if (data.success && data.logged_in && data.customer) {
                Auth.saveLocal(data.customer);
                Auth.renderUserUI(data.customer);
                return data.customer;
            }
            const local = Auth.getLocal();
            const identifier = local && (local.email || local.phone);
            if (identifier) {
                const restored = await Auth.restoreSession(identifier);
                if (restored.customer) return restored.customer;
                if (restored.status === 404) {
                    Auth.clearLocal();
                    Auth.renderGuestUI();
                    return null;
                }
                if (local && local.name) {
                    Auth.renderUserUI(local);
                    return local;
                }
            }
            Auth.renderGuestUI();
            return null;
        } catch (e) {
            console.error('Auth check error:', e);
            const local = Auth.getLocal();
            if (local && local.name) {
                Auth.renderUserUI(local);
                return local;
            }
            Auth.renderGuestUI();
            return null;
        }
    },
    renderUserUI(customer) {
        const userBtn = document.getElementById('user-menu-btn');
        if (userBtn) {
            userBtn.innerHTML = `
                <span class="user-avatar-tiny" style="width: 24px; height: 24px; border-radius: 50%; background: #F4C542; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.75rem;">
                    ${customer.name.charAt(0)}
                </span>
                <span>${customer.name.split(' ')[0]}</span>
            `;
            userBtn.onclick = () => {
                window.location.href = '/pages/my-account.html';
            };
        }
    },
    renderGuestUI() {
        const userBtn = document.getElementById('user-menu-btn');
        if (userBtn) {
            userBtn.innerHTML = `
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                </svg>
                <span>Login</span>
            `;
            userBtn.onclick = () => {
                window.location.href = '/pages/login.html';
            };
        }
    },
    async logout() {
        try {
            Auth.clearLocal();
            await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
            showToast('Logged out successfully', 'info');
            setTimeout(() => {
                window.location.href = '/';
            }, 500);
        } catch (e) {
            console.error('Logout error:', e);
        }
    }
};

// Public Website Settings & Dynamic Theme Synchronization
const SiteSettings = {
    data: null,
    async init() {
        try {
            const res = await fetch(`${API_BASE}/settings/public`);
            const json = await res.json();
            if (json.success && json.settings) {
                SiteSettings.data = json.settings;
                SiteSettings.applyTheme(json.settings.theme);
                SiteSettings.applyIdentity(json.settings.identity);
                SiteSettings.applyHero(json.settings.hero);
                SiteSettings.applyAbout(json.settings.about);
                SiteSettings.applyContact(json.settings.contact || json.settings.contact_settings);
                SiteSettings.applyAppDownloads(json.settings.app_downloads || json.settings.app_download_settings);
            }
        } catch (e) {
            console.warn('Site settings load error (using static defaults):', e);
        }
    },

    applyTheme(theme) {
        if (!theme) return;
        const root = document.documentElement;
        if (theme.primary_yellow) root.style.setProperty('--primary-yellow', theme.primary_yellow);
        if (theme.primary_yellow_hover) root.style.setProperty('--primary-yellow-hover', theme.primary_yellow_hover);
        if (theme.bg_primary) root.style.setProperty('--bg-primary', theme.bg_primary);
        if (theme.bg_secondary) root.style.setProperty('--bg-secondary', theme.bg_secondary);
        if (theme.text_primary) root.style.setProperty('--text-primary', theme.text_primary);
        if (theme.bg_cream) root.style.setProperty('--bg-cream', theme.bg_cream);
    },

    applyIdentity(identity) {
        if (!identity) return;
        const brandName = identity.name || 'FurniCraft';

        // Update brand text in headers and footers
        document.querySelectorAll('.brand-logo').forEach(bl => {
            const icon = bl.querySelector('.brand-icon');
            if (icon && !identity.logo_url) {
                icon.textContent = brandName.charAt(0);
            }
            const span = bl.querySelector('span:not(.brand-icon)');
            if (span && !identity.logo_url) {
                span.innerHTML = `${brandName.slice(0, 5)}<span class="text-yellow">${brandName.slice(5) || ''}</span>`;
            }
            if (identity.logo_url) {
                let img = bl.querySelector('.custom-brand-logo');
                if (!img) {
                    img = document.createElement('img');
                    img.className = 'custom-brand-logo';
                    img.style.objectFit = 'contain';
                    img.style.marginRight = '8px';
                    bl.prepend(img);
                }
                img.src = identity.logo_url;
                img.style.height = `${identity.logo_size || 38}px`;
                if (icon) icon.style.display = 'none';
            }
        });

        // Update footer copyright
        const footerBottom = document.querySelector('.footer-bottom');
        if (footerBottom) {
            const textNode = footerBottom.firstElementChild;
            if (textNode && textNode.textContent.includes('FurniCraft')) {
                textNode.textContent = textNode.textContent.replace('FurniCraft', brandName);
            }
        }
    },

    applyHero(hero) {
        if (!hero || hero.is_enabled === false) return;
        const heroTitle = document.querySelector('.hero-title');
        const heroSubtitle = document.querySelector('.hero-subtitle');
        const heroBtn = document.querySelector('.hero-cta .btn-primary, .hero-actions .btn-primary');

        if (heroTitle && hero.heading) heroTitle.textContent = hero.heading;
        if (heroSubtitle && hero.subheading) heroSubtitle.textContent = hero.subheading;
        if (heroBtn) {
            if (hero.btn_text) heroBtn.textContent = hero.btn_text;
            if (hero.btn_link) heroBtn.href = hero.btn_link;
        }

        const heroWrap = document.querySelector('.hero-image-wrap, .hero-image');
        if (heroWrap) {
            const isVideo = hero.media_type === 'video' && hero.video_url;
            if (isVideo) {
                let vid = heroWrap.querySelector('video.hero-main-img, video');
                let img = heroWrap.querySelector('img.hero-main-img, img');
                if (img) img.style.display = 'none';

                if (!vid) {
                    vid = document.createElement('video');
                    vid.className = 'hero-main-img';
                    vid.autoplay = true;
                    vid.muted = true;
                    vid.loop = true;
                    vid.playsInline = true;
                    vid.style.cssText = 'width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block;';
                    heroWrap.prepend(vid);
                }
                vid.style.display = 'block';
                if (hero.poster_url || hero.image_url) vid.poster = hero.poster_url || hero.image_url;
                if (vid.src !== hero.video_url && !vid.src.endsWith(hero.video_url)) {
                    vid.src = hero.video_url;
                    vid.load();
                }
            } else {
                let vid = heroWrap.querySelector('video.hero-main-img, video');
                if (vid) {
                    vid.pause();
                    vid.style.display = 'none';
                }
                let img = heroWrap.querySelector('img.hero-main-img, img');
                if (img && hero.image_url) {
                    img.style.display = 'block';
                    img.src = hero.image_url;
                }
            }
        }
    },

    applyAbout(about) {
        if (!about) return;
        const aboutHeroTitle = document.querySelector('.about-hero h1');
        const aboutHeroSub = document.querySelector('.about-hero p');
        if (aboutHeroTitle && about.heading) aboutHeroTitle.textContent = about.heading;
        if (aboutHeroSub && about.tagline) aboutHeroSub.textContent = about.tagline;

        const storyText = document.getElementById('about-story-text');
        if (storyText && about.story) storyText.textContent = about.story;

        const missionText = document.getElementById('about-mission-text');
        if (missionText && about.mission) missionText.textContent = about.mission;

        const visionText = document.getElementById('about-vision-text');
        if (visionText && about.vision) visionText.textContent = about.vision;

        const storyImg = document.getElementById('about-story-img');
        if (storyImg && about.image_url) storyImg.src = about.image_url;
    },

    applyContact(contact) {
        if (!contact) return;

        // 1. Top Announcement Bar
        const topBar = document.querySelector('.top-bar');
        if (topBar) {
            if (contact.is_announcement_enabled === false) {
                topBar.style.display = 'none';
            } else {
                topBar.style.display = 'block';
                const annText = topBar.querySelector('.top-bar-content > div:first-child span');
                if (annText && contact.announcement_text) {
                    annText.textContent = contact.announcement_text;
                }
                const careLink = topBar.querySelector('.top-bar-content a[href*="contact"], .top-bar-care');
                if (careLink && contact.customer_care_phone) {
                    careLink.textContent = `📞 Customer Care: ${contact.customer_care_phone}`;
                }
                const topExtraLink = topBar.querySelector('.top-bar-content a:last-child');
                if (topExtraLink && contact.top_link_text) {
                    topExtraLink.textContent = contact.top_link_text;
                    if (contact.top_link_url) topExtraLink.href = contact.top_link_url;
                }
            }
        }

        // 2. Footer Brand Bio, Address, Support Phone, Email & Social Links
        const footerBrand = document.querySelector('.footer-brand');
        if (footerBrand) {
            const footerBio = footerBrand.querySelector('p');
            if (footerBio && contact.footer_desc) {
                footerBio.textContent = contact.footer_desc;
            }

            let contactBox = footerBrand.querySelector('.footer-contact-details') || footerBrand.querySelector('div[style*="color: #D1D5DB"]');
            if (contactBox) {
                contactBox.className = 'footer-contact-details';
                const addr = contact.address || 'Ground Floor Showroom & Warehouse Yard';
                const phone = contact.support_phone || '+91 98765 43210';
                const email = contact.support_email || 'support@furnicraft.in';

                let socialHtml = '';
                if (contact.instagram_url || contact.facebook_url || contact.whatsapp_number) {
                    const waLink = contact.whatsapp_number ? (contact.whatsapp_number.startsWith('http') ? contact.whatsapp_number : `https://wa.me/${contact.whatsapp_number.replace(/[^0-9]/g, '')}`) : '';
                    socialHtml = `
                        <div class="footer-social-links" style="display: flex; gap: 14px; margin-top: 14px; align-items: center;">
                            ${contact.instagram_url ? `<a href="${contact.instagram_url}" target="_blank" rel="noopener noreferrer" title="Instagram" style="color: var(--primary-yellow); font-size: 1.15rem; text-decoration: none; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.15)'" onmouseout="this.style.transform='scale(1)'">📸</a>` : ''}
                            ${contact.facebook_url ? `<a href="${contact.facebook_url}" target="_blank" rel="noopener noreferrer" title="Facebook" style="color: var(--primary-yellow); font-size: 1.15rem; text-decoration: none; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.15)'" onmouseout="this.style.transform='scale(1)'">📘</a>` : ''}
                            ${waLink ? `<a href="${waLink}" target="_blank" rel="noopener noreferrer" title="WhatsApp" style="color: #10B981; font-size: 1.15rem; text-decoration: none; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.15)'" onmouseout="this.style.transform='scale(1)'">💬</a>` : ''}
                        </div>
                    `;
                }

                contactBox.innerHTML = `
                    <div style="margin-bottom: 5px;">📍 ${addr}</div>
                    <div style="margin-bottom: 5px;">📞 Support: <a href="tel:${phone.replace(/[^0-9+]/g, '')}" style="color: inherit; text-decoration: none; font-weight: 600;">${phone}</a></div>
                    <div>✉️ <a href="mailto:${email}" style="color: inherit; text-decoration: none;">${email}</a></div>
                    ${socialHtml}
                `;
            }
        }

        // 3. Contact page dynamic elements
        const contactPageAddress = document.getElementById('contact-page-address');
        const contactPagePhone = document.getElementById('contact-page-phone');
        const contactPageEmail = document.getElementById('contact-page-email');
        if (contactPageAddress && contact.address) contactPageAddress.textContent = contact.address;
        if (contactPagePhone && contact.support_phone) contactPagePhone.textContent = contact.support_phone;
        if (contactPageEmail && contact.support_email) contactPageEmail.textContent = contact.support_email;
    },

    applyAppDownloads(app) {
        if (!app) return;
        const playEnabled = Boolean(app.google_play_enabled && app.google_play_url);
        const appleEnabled = Boolean(app.apple_store_enabled && app.apple_store_url);

        const footerBottom = document.querySelector('.footer-bottom');
        if (!footerBottom) return;

        let appSection = document.getElementById('footer-app-downloads');

        if (!playEnabled && !appleEnabled) {
            if (appSection) appSection.style.display = 'none';
            return;
        }

        if (!appSection) {
            appSection = document.createElement('div');
            appSection.id = 'footer-app-downloads';
            appSection.className = 'footer-app-downloads-section';
            appSection.style.cssText = 'border-top: 1px solid rgba(255, 255, 255, 0.1); padding: 26px 0 20px 0; margin-top: 24px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px;';
            footerBottom.parentNode.insertBefore(appSection, footerBottom);
        }

        appSection.style.display = 'flex';

        const title = app.section_title || 'Experience FurniCraft On Mobile';
        const desc = app.section_subtitle || app.section_desc || 'Shop curated collections, preview furniture in AR and track real-time deliveries.';

        let badgesHtml = '';
        if (playEnabled) {
            badgesHtml += `
                <a href="${app.google_play_url}" target="_blank" rel="noopener noreferrer" class="app-store-badge-btn" style="display: inline-flex; align-items: center; gap: 10px; background: #000000; color: #FFFFFF; border: 1px solid #4B5563; border-radius: 8px; padding: 8px 18px; text-decoration: none; transition: transform 0.2s, border-color 0.2s;" onmouseover="this.style.borderColor='var(--primary-yellow, #F4C542)'; this.style.transform='translateY(-2px)'" onmouseout="this.style.borderColor='#4B5563'; this.style.transform='translateY(0)'">
                    <span style="font-size: 1.4rem; line-height: 1;">▶</span>
                    <span style="display: flex; flex-direction: column; text-align: left;">
                        <span style="font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.8;">GET IT ON</span>
                        <span style="font-size: 0.875rem; font-weight: 700; color: #FFFFFF;">Google Play</span>
                    </span>
                </a>
            `;
        }
        if (appleEnabled) {
            badgesHtml += `
                <a href="${app.apple_store_url}" target="_blank" rel="noopener noreferrer" class="app-store-badge-btn" style="display: inline-flex; align-items: center; gap: 10px; background: #000000; color: #FFFFFF; border: 1px solid #4B5563; border-radius: 8px; padding: 8px 18px; text-decoration: none; transition: transform 0.2s, border-color 0.2s;" onmouseover="this.style.borderColor='var(--primary-yellow, #F4C542)'; this.style.transform='translateY(-2px)'" onmouseout="this.style.borderColor='#4B5563'; this.style.transform='translateY(0)'">
                    <span style="font-size: 1.4rem; line-height: 1;">🍏</span>
                    <span style="display: flex; flex-direction: column; text-align: left;">
                        <span style="font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.8;">Download on the</span>
                        <span style="font-size: 0.875rem; font-weight: 700; color: #FFFFFF;">App Store</span>
                    </span>
                </a>
            `;
        }

        appSection.innerHTML = `
            <div>
                <h4 style="font-size: 1rem; font-weight: 700; color: #FFFFFF; margin-bottom: 4px;">${title}</h4>
                <p style="font-size: 0.8125rem; color: #9CA3AF; margin: 0;">${desc}</p>
            </div>
            <div style="display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
                ${badgesHtml}
            </div>
        `;
    },


};

// Mobile Off-Canvas Drawer setup with dynamic auto-injection fallback
function initMobileNav() {
    let mobileToggle = document.getElementById('mobile-toggle');
    let drawer = document.getElementById('mobile-drawer');
    let backdrop = document.getElementById('drawer-backdrop');

    // Auto-create backdrop if missing
    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'drawer-backdrop';
        backdrop.className = 'drawer-backdrop';
        document.body.appendChild(backdrop);
    }

    // Auto-create mobile drawer if missing
    if (!drawer) {
        drawer = document.createElement('div');
        drawer.id = 'mobile-drawer';
        drawer.className = 'mobile-nav-drawer';
        drawer.innerHTML = `
            <div class="drawer-header">
                <span style="font-family: var(--font-serif, 'Playfair Display', serif); font-size: 1.35rem; font-weight: 700;">Furni<span class="text-yellow" style="color: var(--primary-yellow, #F4C542);">Craft</span></span>
                <button type="button" id="drawer-close" class="drawer-close" aria-label="Close navigation menu">✕</button>
            </div>
            <div style="padding: 14px 20px 6px 20px;">
                <form id="drawer-search-form" action="/pages/products.html" method="GET" style="display: flex; gap: 8px;">
                    <input type="text" name="q" placeholder="Search furniture..." style="flex: 1; padding: 10px 14px; border: 1px solid var(--border-light, #E5E7EB); border-radius: 6px; font-size: 0.875rem;">
                    <button type="submit" class="btn btn-primary btn-sm" style="padding: 0 14px; font-size: 0.875rem;">🔍</button>
                </form>
            </div>
            <ul class="mobile-menu-links">
                <li><a href="/">🏠 Home</a></li>
                <li><a href="/pages/products.html">🛋️ All Furniture</a></li>
                <li><a href="/pages/products.html?category=Living Room">🛋️ Living Room</a></li>
                <li><a href="/pages/products.html?category=Bedroom">🛏️ Bedroom</a></li>
                <li><a href="/pages/products.html?category=Dining Room">🍽️ Dining Room</a></li>
                <li><a href="/pages/products.html?category=Office Furniture">💼 Office Desks</a></li>
                <li><a href="/pages/wishlist.html">❤️ My Wishlist</a></li>
                <li><a href="/pages/cart.html">🛒 Shopping Cart</a></li>
                <li><a href="/pages/my-account.html">👤 My Account</a></li>
                <li><a href="/pages/my-orders.html">📦 My Orders</a></li>
                <li><a href="/pages/about.html">✨ About Us</a></li>
                <li><a href="/pages/contact.html">📞 Contact Us</a></li>
                <li><a href="/pages/policy.html?type=store-policy">📜 Store Policies</a></li>
            </ul>
        `;
        document.body.appendChild(drawer);
    }

    // Auto-create mobile toggle button in navbar if missing
    if (!mobileToggle) {
        const navActions = document.querySelector('.nav-actions');
        if (navActions) {
            mobileToggle = document.createElement('button');
            mobileToggle.type = 'button';
            mobileToggle.id = 'mobile-toggle';
            mobileToggle.className = 'mobile-toggle';
            mobileToggle.setAttribute('aria-label', 'Toggle navigation menu');
            mobileToggle.innerHTML = '☰';
            navActions.appendChild(mobileToggle);
        }
    }

    if (!mobileToggle) return;

    function openMenu() {
        if (drawer) drawer.classList.add('open');
        if (backdrop) backdrop.classList.add('open');
        document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
        if (drawer) drawer.classList.remove('open');
        if (backdrop) backdrop.classList.remove('open');
        document.body.style.overflow = '';
    }

    mobileToggle.removeEventListener('click', openMenu);
    mobileToggle.addEventListener('click', openMenu);

    const closeBtn = drawer.querySelector('#drawer-close') || document.getElementById('drawer-close');
    if (closeBtn) {
        closeBtn.removeEventListener('click', closeMenu);
        closeBtn.addEventListener('click', closeMenu);
    }

    backdrop.removeEventListener('click', closeMenu);
    backdrop.addEventListener('click', closeMenu);

    // Close when clicking any link inside drawer
    drawer.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', closeMenu);
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && drawer.classList.contains('open')) {
            closeMenu();
        }
    });
}

// Global Image fallback
window.handleImgError = function(img) {
    img.onerror = null;
    img.src = 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80';
};

// Initialize badges, auth and live theme on DOM load
document.addEventListener('DOMContentLoaded', () => {
    Cart.updateBadge();
    Wishlist.updateBadge();
    Auth.check();
    SiteSettings.init();
    initMobileNav();

    // Global Search redirect
    const searchForm = document.getElementById('header-search-form');
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = searchForm.querySelector('input');
            const term = input ? input.value.trim() : '';
            if (term) {
                window.location.href = `/pages/products.html?q=${encodeURIComponent(term)}`;
            }
        });
    }
});
