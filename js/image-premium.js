// ==========================================================
// WEBZONEBW v2.4 - Premium Image Experience
// ==========================================================

class PremiumImageExperience {
    constructor() {
        this.lightbox = null;
        this.currentImageIndex = 0;
        this.images = [];
        this.currentScale = 1;
        this.maxScale = 3;
        this.minScale = 0.5;
        this.scaleStep = 0.25;
        this.isDragging = false;
        this.dragStart = { x: 0, y: 0 };
        this.imagePosition = { x: 0, y: 0 };
        
        this.init();
    }

    init() {
        this.setupImageContainers();
        this.setupLightbox();
        this.setupKeyboardNavigation();
        this.setupTouchSupport();
    }

    // ==========================================================
    // 01 - Setup Premium Image Containers
    // ==========================================================

    setupImageContainers() {
        // Wrap all existing images in premium containers
        const images = document.querySelectorAll('img:not(.lightbox-image):not(.skip-premium)');
        
        images.forEach((img, index) => {
            // Skip if already wrapped or in lightbox
            if (img.closest('.image-premium-container')) return;
            
            // Skip decorative images, logos, and images that already have meaningful links
            if (this.shouldSkipImage(img)) return;
            
            this.wrapImage(img, index);
        });
    }

    shouldSkipImage(img) {
        const src = img.src || '';
        const alt = img.alt || '';
        
        // Skip decorative images
        if (alt.toLowerCase().includes('decorative') || 
            alt.toLowerCase().includes('logo') ||
            alt.toLowerCase().includes('icon') ||
            alt.toLowerCase().includes('background')) {
            return true;
        }
        
        // Skip if image is already a link (meaningful action)
        if (img.closest('a') && img.closest('a').href !== window.location.href) {
            return true;
        }
        
        // Skip if image is part of a navigation element
        if (img.closest('nav') || img.closest('.logo')) {
            return true;
        }
        
        return false;
    }

    wrapImage(img, index) {
        const container = document.createElement('div');
        container.className = 'image-premium-container';
        container.dataset.imageIndex = index;
        
        // Create zoom indicator
        const zoomIndicator = document.createElement('div');
        zoomIndicator.className = 'image-zoom-indicator';
        
        // Insert container before image
        img.parentNode.insertBefore(container, img);
        
        // Move image inside container
        container.appendChild(img);
        container.appendChild(zoomIndicator);
        
        // Add click event for lightbox
        container.addEventListener('click', (e) => {
            if (!e.target.closest('a')) { // Don't trigger if image is inside a link
                this.openLightbox(img, index);
            }
        });
        
        // Add mouse wheel zoom
        container.addEventListener('wheel', (e) => {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -1 : 1;
            this.zoomImage(container, delta);
        });
        
        // Add keyboard support
        container.setAttribute('tabindex', '0');
        container.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.openLightbox(img, index);
            }
        });
    }

    // ==========================================================
    // 02 - Lightbox System
    // ==========================================================

    setupLightbox() {
        // Create lightbox overlay
        this.lightbox = document.createElement('div');
        this.lightbox.className = 'image-lightbox-overlay';
        this.lightbox.setAttribute('role', 'dialog');
        this.lightbox.setAttribute('aria-label', 'Image viewer');
        this.lightbox.setAttribute('aria-modal', 'true');
        
        // Create lightbox container
        const container = document.createElement('div');
        container.className = 'image-lightbox-container';
        
        // Create image element
        const lightboxImg = document.createElement('img');
        lightboxImg.className = 'lightbox-image';
        lightboxImg.setAttribute('alt', '');
        
        // Create controls
        const controls = document.createElement('div');
        controls.className = 'image-lightbox-controls';
        controls.innerHTML = `
            <button class="lightbox-control-btn" title="Close" aria-label="Close image viewer">
                ✕
            </button>
        `;
        
        // Create navigation
        const navPrev = document.createElement('button');
        navPrev.className = 'image-lightbox-nav prev';
        navPrev.setAttribute('title', 'Previous image');
        navPrev.setAttribute('aria-label', 'Previous image');
        navPrev.innerHTML = '‹';
        
        const navNext = document.createElement('button');
        navNext.className = 'image-lightbox-nav next';
        navNext.setAttribute('title', 'Next image');
        navNext.setAttribute('aria-label', 'Next image');
        navNext.innerHTML = '›';
        
        // Create zoom controls
        const zoomControls = document.createElement('div');
        zoomControls.className = 'image-lightbox-zoom-controls';
        zoomControls.innerHTML = `
            <button class="lightbox-zoom-btn" title="Zoom out" aria-label="Zoom out">
                ➖
            </button>
            <button class="lightbox-zoom-btn" title="Reset zoom" aria-label="Reset zoom">
                🔄
            </button>
            <button class="lightbox-zoom-btn" title="Zoom in" aria-label="Zoom in">
                ➕
            </button>
        `;
        
        // Create zoom info
        const zoomInfo = document.createElement('div');
        zoomInfo.className = 'lightbox-zoom-info';
        zoomInfo.textContent = '100%';
        
        // Create gallery info
        const galleryInfo = document.createElement('div');
        galleryInfo.className = 'image-gallery-info';
        
        // Create loading indicator
        const loading = document.createElement('div');
        loading.className = 'lightbox-loading';
        
        // Assemble lightbox
        container.appendChild(lightboxImg);
        container.appendChild(controls);
        container.appendChild(navPrev);
        container.appendChild(navNext);
        container.appendChild(zoomControls);
        container.appendChild(zoomInfo);
        container.appendChild(galleryInfo);
        container.appendChild(loading);
        
        this.lightbox.appendChild(container);
        document.body.appendChild(this.lightbox);
        
        // Setup event listeners
        this.setupLightboxEvents();
    }

    setupLightboxEvents() {
        const closeBtn = this.lightbox.querySelector('.lightbox-control-btn');
        const prevBtn = this.lightbox.querySelector('.image-lightbox-nav.prev');
        const nextBtn = this.lightbox.querySelector('.image-lightbox-nav.next');
        const zoomInBtn = this.lightbox.querySelector('.lightbox-zoom-btn:nth-child(3)');
        const zoomOutBtn = this.lightbox.querySelector('.lightbox-zoom-btn:nth-child(1)');
        const resetBtn = this.lightbox.querySelector('.lightbox-zoom-btn:nth-child(2)');
        const lightboxImg = this.lightbox.querySelector('.lightbox-image');
        
        // Close events
        closeBtn.addEventListener('click', () => this.closeLightbox());
        this.lightbox.addEventListener('click', (e) => {
            if (e.target === this.lightbox) {
                this.closeLightbox();
            }
        });
        
        // Navigation events
        prevBtn.addEventListener('click', () => this.navigateImage(-1));
        nextBtn.addEventListener('click', () => this.navigateImage(1));
        
        // Zoom events
        zoomInBtn.addEventListener('click', () => this.zoomLightbox(1));
        zoomOutBtn.addEventListener('click', () => this.zoomLightbox(-1));
        resetBtn.addEventListener('click', () => this.resetLightboxZoom());
        
        // Keyboard navigation
        this.lightbox.addEventListener('keydown', (e) => {
            switch(e.key) {
                case 'Escape':
                    this.closeLightbox();
                    break;
                case 'ArrowLeft':
                    this.navigateImage(-1);
                    break;
                case 'ArrowRight':
                    this.navigateImage(1);
                    break;
                case '+':
                case '=':
                    this.zoomLightbox(1);
                    break;
                case '-':
                case '_':
                    this.zoomLightbox(-1);
                    break;
                case '0':
                    this.resetLightboxZoom();
                    break;
            }
        });
        
        // Mouse wheel zoom
        this.lightbox.addEventListener('wheel', (e) => {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -1 : 1;
            this.zoomLightbox(delta);
        });
        
        // Drag to pan
        lightboxImg.addEventListener('mousedown', (e) => this.startDrag(e));
        document.addEventListener('mousemove', (e) => this.drag(e));
        document.addEventListener('mouseup', () => this.endDrag());
        
        // Touch support
        lightboxImg.addEventListener('touchstart', (e) => this.startTouch(e));
        lightboxImg.addEventListener('touchmove', (e) => this.touchMove(e));
        lightboxImg.addEventListener('touchend', () => this.endTouch());
    }

    openLightbox(img, index) {
        this.currentImageIndex = index;
        this.images = this.collectImages();
        this.currentScale = 1;
        this.imagePosition = { x: 0, y: 0 };
        
        const lightboxImg = this.lightbox.querySelector('.lightbox-image');
        const galleryInfo = this.lightbox.querySelector('.image-gallery-info');
        const loading = this.lightbox.querySelector('.lightbox-loading');
        
        // Show loading
        loading.style.display = 'block';
        lightboxImg.style.display = 'none';
        
        // Load image
        lightboxImg.onload = () => {
            loading.style.display = 'none';
            lightboxImg.style.display = 'block';
            this.updateLightboxImage();
        };
        
        lightboxImg.src = img.src;
        lightboxImg.alt = img.alt;
        
        // Update gallery info
        galleryInfo.innerHTML = `
            Image <span class="current-image">${index + 1}</span> of <span class="total-images">${this.images.length}</span>
        `;
        
        // Show lightbox
        this.lightbox.classList.add('active');
        document.body.style.overflow = 'hidden';
        
        // Focus for accessibility
        this.lightbox.focus();
    }

    closeLightbox() {
        this.lightbox.classList.remove('active');
        document.body.style.overflow = '';
        this.currentScale = 1;
        this.imagePosition = { x: 0, y: 0 };
        this.updateLightboxImage();
    }

    collectImages() {
        const containers = document.querySelectorAll('.image-premium-container');
        return Array.from(containers).map(container => {
            const img = container.querySelector('img');
            return {
                src: img.src,
                alt: img.alt,
                container: container
            };
        });
    }

    updateLightboxImage() {
        const lightboxImg = this.lightbox.querySelector('.lightbox-image');
        const zoomInfo = this.lightbox.querySelector('.lightbox-zoom-info');
        
        lightboxImg.style.transform = `scale(${this.currentScale}) translate(${this.imagePosition.x}px, ${this.imagePosition.y}px)`;
        zoomInfo.textContent = `${Math.round(this.currentScale * 100)}%`;
    }

    navigateImage(direction) {
        const newIndex = this.currentImageIndex + direction;
        
        if (newIndex >= 0 && newIndex < this.images.length) {
            this.currentImageIndex = newIndex;
            this.currentScale = 1;
            this.imagePosition = { x: 0, y: 0 };
            
            const lightboxImg = this.lightbox.querySelector('.lightbox-image');
            const galleryInfo = this.lightbox.querySelector('.image-gallery-info');
            const loading = this.lightbox.querySelector('.lightbox-loading');
            
            // Show loading
            loading.style.display = 'block';
            lightboxImg.style.display = 'none';
            
            // Load new image
            lightboxImg.onload = () => {
                loading.style.display = 'none';
                lightboxImg.style.display = 'block';
                this.updateLightboxImage();
            };
            
            lightboxImg.src = this.images[newIndex].src;
            lightboxImg.alt = this.images[newIndex].alt;
            
            // Update gallery info
            galleryInfo.innerHTML = `
                Image <span class="current-image">${newIndex + 1}</span> of <span class="total-images">${this.images.length}</span>
            `;
        }
    }

    // ==========================================================
    // 03 - Zoom and Pan Functions
    // ==========================================================

    zoomImage(container, direction) {
        const img = container.querySelector('img');
        const currentScale = parseFloat(img.style.transform.replace('scale(', '').replace(')', '')) || 1;
        const newScale = Math.max(this.minScale, Math.min(this.maxScale, currentScale + (direction * this.scaleStep)));
        
        img.style.transform = `scale(${newScale})`;
    }

    zoomLightbox(direction) {
        const newScale = Math.max(this.minScale, Math.min(this.maxScale, this.currentScale + (direction * this.scaleStep)));
        this.currentScale = newScale;
        this.updateLightboxImage();
    }

    resetLightboxZoom() {
        this.currentScale = 1;
        this.imagePosition = { x: 0, y: 0 };
        this.updateLightboxImage();
    }

    // ==========================================================
    // 04 - Drag and Pan Functions
    // ==========================================================

    startDrag(e) {
        this.isDragging = true;
        this.dragStart = { x: e.clientX - this.imagePosition.x, y: e.clientY - this.imagePosition.y };
        this.lightbox.style.cursor = 'grabbing';
    }

    drag(e) {
        if (!this.isDragging) return;
        
        e.preventDefault();
        this.imagePosition = {
            x: e.clientX - this.dragStart.x,
            y: e.clientY - this.dragStart.y
        };
        this.updateLightboxImage();
    }

    endDrag() {
        this.isDragging = false;
        this.lightbox.style.cursor = 'grab';
    }

    // Touch events for mobile
    startTouch(e) {
        if (e.touches.length === 1) {
            this.isDragging = true;
            this.dragStart = {
                x: e.touches[0].clientX - this.imagePosition.x,
                y: e.touches[0].clientY - this.imagePosition.y
            };
        }
    }

    TouchMove(e) {
        if (!this.isDragging || e.touches.length !== 1) return;
        
        e.preventDefault();
        this.imagePosition = {
            x: e.touches[0].clientX - this.dragStart.x,
            y: e.touches[0].clientY - this.dragStart.y
        };
        this.updateLightboxImage();
    }

    endTouch() {
        this.isDragging = false;
    }

    // ==========================================================
    // 05 - Keyboard Navigation
    // ==========================================================

    setupKeyboardNavigation() {
        document.addEventListener('keydown', (e) => {
            // Global keyboard shortcuts
            if (e.key === 'Escape' && this.lightbox.classList.contains('active')) {
                this.closeLightbox();
            }
        });
    }

    // ==========================================================
    // 06 - Touch Support
    // ==========================================================

    setupTouchSupport() {
        // Handle touch events for mobile
        document.addEventListener('touchstart', (e) => {
            // Handle touch interactions
        });
    }
}

// ==========================================================
// Initialize Premium Image Experience
// ==========================================================

document.addEventListener('DOMContentLoaded', () => {
    const premiumImageExperience = new PremiumImageExperience();
    
    // Make it globally available for debugging
    window.premiumImageExperience = premiumImageExperience;
});

// ==========================================================
// Utility Functions
// ==========================================================

// Function to add premium image experience to specific containers
function addPremiumImageExperienceToContainer(containerSelector) {
    const containers = document.querySelectorAll(containerSelector);
    containers.forEach(container => {
        const images = container.querySelectorAll('img');
        images.forEach((img, index) => {
            if (!img.closest('.image-premium-container')) {
                premiumImageExperience.wrapImage(img, index);
            }
        });
    });
}

// Function to refresh premium image experience (useful for dynamic content)
function refreshPremiumImageExperience() {
    if (window.premiumImageExperience) {
        window.premiumImageExperience.setupImageContainers();
    }
}