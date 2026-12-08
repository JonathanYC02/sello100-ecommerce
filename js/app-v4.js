// ==========================================
// 1. VARIABLES GLOBALES
// ==========================================
const GOOGLE_SHEETS_API = 'https://script.google.com/macros/s/AKfycbyAyFb8r7kqhfY8aLRfhk5vudQHRNrQAxhzgB7TynjUtLZcdcGPSzuBg82aTd-a799F/exec';

let productos = [];
let cart = JSON.parse(localStorage.getItem('sello100_cart')) || [];
let shippingCost = 0;
let selectedProduct = null;
let selectedSize = null;
let selectedColor = null;
let currentImages = [];
let currentImageIndex = 0;
let carouselInterval = null;
let map, marker;
let metodoEnvioActual = 'personal';
let checkoutCurrentStep = 1; // 1: Pago, 2: Datos, 3: Listo

// ==========================================
// 2. SISTEMA DE NOTIFICACIONES (TOASTS)
// ==========================================
function mostrarToast(mensaje, tipo = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${tipo}`;
    let icono = 'fa-circle-info';
    if (tipo === 'success') icono = 'fa-circle-check';
    if (tipo === 'error') icono = 'fa-circle-exclamation';
    toast.innerHTML = `<i class="fa-solid ${icono}"></i> <span>${mensaje}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 100);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => { if (container.contains(toast)) container.removeChild(toast); }, 400);
    }, 3500);
}

// ==========================================
// 3. PRELOADER
// ==========================================
function ocultarPreloader() {
    const preloader = document.getElementById('preloader');
    if (preloader) {
        preloader.classList.add('hidden');
        setTimeout(() => { if(preloader) preloader.style.display = 'none'; }, 800);
    }
}
let preloaderTimeout = setTimeout(ocultarPreloader, 2500);

// ==========================================
// 4. CARGA DE PRODUCTOS
// ==========================================
async function cargarProductosDesdeDB() {
    return new Promise((resolve, reject) => {
        const callbackName = 'jsonpCallback_' + Date.now();
        const script = document.createElement('script');

        window[callbackName] = (data) => {
            try {
                const lista = Array.isArray(data) ? data : [];
                productos = lista.map((p, idx) => {
                    const rawImgs = [ ...(p.imagen ? String(p.imagen).split(';') : []), p.imagen2, p.imagen3 ];
                    const galeria = [...new Set(rawImgs.map(url => (url ? String(url).trim() : '')).filter(url => url !== ''))];
                    return {
                        id: Number(p.id) || (idx + 1),
                        nombre: String(p.nombre || 'Producto sin nombre').trim(),
                        precio: Number(p.precio) || 0,
                        descripcion: p.descripcion ? String(p.descripcion).trim() : '',
                        imagen: galeria[0] || '',
                        galeria: galeria.length ? galeria : ['https://via.placeholder.com/600x600?text=SELLO+100'],
                        tallas: p.tallas ? String(p.tallas).split(',').map(t => t.trim()).filter(Boolean) : ['S', 'M', 'L', 'XL'],
                        color: p.color || 'Negro, Blanco',
                        tela: p.tela ? String(p.tela).trim() : ''
                    };
                });
                clearTimeout(preloaderTimeout);
                ocultarPreloader();
                renderProducts(productos);
                resolve();
            } catch (error) { reject(error); } 
            finally { 
                if(script.parentNode) script.parentNode.removeChild(script); 
                delete window[callbackName]; 
            }
        };
        
        script.src = `${GOOGLE_SHEETS_API}?callback=${callbackName}`;
        script.onerror = () => reject(new Error('Error cargando Google Sheets'));
        document.body.appendChild(script);
    }).catch(error => {
        console.error('Error cargando productos:', error);
        clearTimeout(preloaderTimeout);
        ocultarPreloader();
        const grid = document.getElementById('products-grid');
        if (grid) grid.innerHTML = `<p style="text-align:center; color:#ff4444; grid-column: 1/-1;">Error al cargar productos.</p>`;
    });
}

// ==========================================
// 5. RENDERIZADO Y FILTROS
// ==========================================
function renderProducts(listaProductos) {
    const productsGrid = document.getElementById('products-grid');
    if (!productsGrid) return; 
    productsGrid.innerHTML = '';
    if(listaProductos.length === 0) {
        productsGrid.innerHTML = '<p style="text-align:center; width:100%; color:#888; grid-column: 1/-1;">No se encontraron productos.</p>';
        return;
    }
    listaProductos.forEach(product => {
        productsGrid.innerHTML += `
            <div class="product-card reveal-up" onclick="openQuickview(${product.id})">
                <div class="product-img-container">
                    <img src="${product.imagen}" alt="${product.nombre}" class="product-img" loading="lazy" onerror="this.src='https://via.placeholder.com/300x300?text=SELLO+100'">
                </div>
                <h3 class="product-title">${product.nombre}</h3>
                <p class="product-price">$${product.precio.toFixed(2)}</p>
                <button class="btn-add-cart" onclick="event.stopPropagation(); openQuickview(${product.id})">Ver Opciones</button>
            </div>
        `;
    });
    document.querySelectorAll('.product-card').forEach((card, index) => {
        card.style.transitionDelay = `${index * 0.08}s`;
        setTimeout(() => card.classList.add('active'), 100);
    });
}

function aplicarFiltros(termino, categoria) {
    let filtrados = productos;
    if (termino) filtrados = filtrados.filter(p => p.nombre.toLowerCase().includes(termino));
    if (categoria !== 'todos') filtrados = filtrados.filter(p => p.nombre.toLowerCase().includes(categoria));
    renderProducts(filtrados);
}

// ==========================================
// 6. VISTA RÁPIDA (MODAL)
// ==========================================
function openQuickview(id) {
    const prod = productos.find(p => p.id === id);
    if (!prod) return;
    selectedProduct = prod;
    selectedSize = null;
    selectedColor = null;
    currentImages = prod.galeria || [prod.imagen];
    currentImageIndex = 0;
    if (carouselInterval) clearInterval(carouselInterval);
    document.getElementById('qv-title').innerText = prod.nombre;
    document.getElementById('qv-price').innerText = `$${prod.precio.toFixed(2)}`;
    document.getElementById('qv-desc').innerText = prod.descripcion || 'Sin descripción adicional.'; 
    const colorTextElement = document.getElementById('color-seleccionado');
    if (colorTextElement) colorTextElement.innerText = '(Elige uno)';
    updateCarousel();
    if (currentImages.length > 1) carouselInterval = setInterval(() => { moveCarousel(1); }, 5000);

    const sizesContainer = document.getElementById('qv-sizes');
    sizesContainer.innerHTML = '';
    prod.tallas.forEach(talla => {
        const btn = document.createElement('button');
        btn.className = 'size-btn';
        btn.innerText = talla.trim();
        btn.onclick = () => { selectedSize = talla.trim(); document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); };
        sizesContainer.appendChild(btn);
    });

    const colorsContainer = document.getElementById('qv-colors');
    colorsContainer.innerHTML = '';
    const colores = prod.color ? prod.color.split(',') : ['Negro', 'Blanco'];
    colores.forEach(color => {
        const btn = document.createElement('button');
        btn.className = 'color-btn';
        let bgColor = '#000';
        if(color.toLowerCase().includes('blanco')) bgColor = '#fff';
        if(color.toLowerCase().includes('gris')) bgColor = '#888';
        if(color.toLowerCase().includes('rojo')) bgColor = '#ff0000';
        if(color.toLowerCase().includes('azul')) bgColor = '#0000ff';
        if(color.toLowerCase().includes('verde')) bgColor = '#008000';
        if(color.toLowerCase().includes('beige')) bgColor = '#f5f5dc';
        btn.style.backgroundColor = bgColor;
        btn.title = color.trim();
        btn.onclick = () => {
            selectedColor = color.trim();
            document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            if(color.toLowerCase().includes('blanco')) btn.style.border = '2px solid var(--gold-primary)';
            if (colorTextElement) colorTextElement.innerText = `(${color.trim()})`;
        };
        colorsContainer.appendChild(btn);
    });

    document.body.classList.add('cart-open');
    document.getElementById('quickview-modal').classList.add('active');
}

function updateCarousel() {
    const imgElement = document.getElementById('qv-image');
    const dotsContainer = document.getElementById('carousel-dots');
    if (currentImages.length > 0) {
        imgElement.style.opacity = 0;
        setTimeout(() => { imgElement.src = currentImages[currentImageIndex]; imgElement.style.opacity = 1; }, 300);
    }
    dotsContainer.innerHTML = '';
    if (currentImages.length > 1) {
        currentImages.forEach((_, index) => {
            const dot = document.createElement('span');
            dot.className = `carousel-dot ${index === currentImageIndex ? 'active' : ''}`;
            dot.onclick = () => { 
                currentImageIndex = index; updateCarousel(); 
                if (carouselInterval) clearInterval(carouselInterval);
                carouselInterval = setInterval(() => moveCarousel(1), 5000);
            };
            dotsContainer.appendChild(dot);
        });
    }
    const prevBtn = document.querySelector('.carousel-btn.prev');
    const nextBtn = document.querySelector('.carousel-btn.next');
    if (currentImages.length <= 1) {
        if(prevBtn) prevBtn.style.display = 'none';
        if(nextBtn) nextBtn.style.display = 'none';
    } else {
        if(prevBtn) prevBtn.style.display = 'flex';
        if(nextBtn) nextBtn.style.display = 'flex';
    }
}

function moveCarousel(direction) {
    if (currentImages.length <= 1) return;
    currentImageIndex += direction;
    if (currentImageIndex >= currentImages.length) currentImageIndex = 0;
    if (currentImageIndex < 0) currentImageIndex = currentImages.length - 1;
    updateCarousel();
}

function addToCartFromQuickview() {
    if (!selectedSize) return mostrarToast("Por favor, selecciona una talla.", "error");
    if (!selectedColor) return mostrarToast("Por favor, selecciona un color.", "error");
    const itemToAdd = { ...selectedProduct, tallaElegida: selectedSize, colorElegido: selectedColor, cartId: Date.now() };
    cart.push(itemToAdd);
    saveCart();
    updateCartUI();
    if (carouselInterval) clearInterval(carouselInterval);
    document.body.classList.remove('cart-open');
    document.getElementById('quickview-modal').classList.remove('active');
    mostrarToast("Producto añadido al carrito.", "success");
    const cartCount = document.getElementById('cart-count');
    if (cartCount) { cartCount.style.transform = 'scale(1.5)'; setTimeout(() => cartCount.style.transform = 'scale(1)', 200); }
}

// ==========================================
// 7. CARRITO Y LÓGICA DE ENVÍO
// ==========================================
function saveCart() { localStorage.setItem('sello100_cart', JSON.stringify(cart)); }

function updateCartUI() {
    const cartCount = document.getElementById('cart-count');
    if(cartCount) cartCount.innerText = cart.length;

    const cartItemsContainer = document.getElementById('cart-items');
    if (!cartItemsContainer) return;
    cartItemsContainer.innerHTML = '';
    let subtotal = 0;

    cart.forEach((item, index) => {
        subtotal += item.precio;
        cartItemsContainer.innerHTML += `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 5px;">
                <div style="font-size: 0.85rem;">
                    <strong>${item.nombre}</strong><br>
                    <span style="color: #aaa;">Talla: ${item.tallaElegida} | Color: ${item.colorElegido}</span>
                </div>
                <span style="color: var(--gold-primary); font-weight: bold;">$${item.precio.toFixed(2)}</span>
                <button onclick="removeFromCart(${index})" style="background:none; border:none; color: #ff4444; cursor:pointer;"><i class="fa-solid fa-trash"></i></button>
            </div>
        `;
    });

    const subtotalElement = document.getElementById('subtotal-price');
    const totalElement = document.getElementById('total-price');
    const shippingDisplayElement = document.getElementById('shipping-display-value');

    if (subtotalElement) subtotalElement.innerText = subtotal.toFixed(2);
    
    // Actualizar el visor del costo de envío en el resumen
    if (shippingDisplayElement) {
        if (metodoEnvioActual === 'retiro') {
            shippingDisplayElement.innerText = 'Gratis';
            shippingDisplayElement.style.color = '#25d366'; // Verde para gratis
        } else {
            shippingDisplayElement.innerText = shippingCost.toFixed(2);
            shippingDisplayElement.style.color = '#fff'; // Blanco para el costo normal
        }
    }

    if (totalElement) {
        totalElement.innerText = (subtotal + shippingCost).toFixed(2);
        // Animación para resaltar el cambio en el Total
        totalElement.classList.remove('price-updated');
        void totalElement.offsetWidth; 
        totalElement.classList.add('price-updated');
    }
}

function removeFromCart(index) {
    cart.splice(index, 1);
    saveCart();
    updateCartUI();
    mostrarToast("Producto eliminado del carrito.", "info");
}

// Cambiar método de envío
function cambiarMetodoEnvio(metodo) {
    metodoEnvioActual = metodo;
    
    // Actualizar UI de tarjetas (si usas el diseño nuevo)
    const cards = document.querySelectorAll('.shipping-method-card');
    if(cards.length > 0) {
        cards.forEach(c => c.classList.remove('active'));
        const activeCard = document.getElementById(`card-${metodo}`);
        if(activeCard) activeCard.classList.add('active');
    }

    const mapContainer = document.getElementById('map-container');
    const servientregaFields = document.getElementById('servientrega-fields');
    const shippingResult = document.getElementById('shipping-result');

    if (metodo === 'personal') {
        if(mapContainer) mapContainer.style.display = 'block';
        if(shippingResult) shippingResult.style.display = 'flex';
        if(servientregaFields) servientregaFields.style.display = 'none';
        initMap(); 
        if (!marker) {
            shippingCost = 2.00; // Base si no hay marcador
        }
    } else if (metodo === 'servientrega') {
        if(mapContainer) mapContainer.style.display = 'none';
        if(shippingResult) shippingResult.style.display = 'none';
        if(servientregaFields) servientregaFields.style.display = 'block';
        shippingCost = 5.00;
        marker = null; 
    } else if (metodo === 'retiro') {
        if(mapContainer) mapContainer.style.display = 'none';
        if(shippingResult) shippingResult.style.display = 'none';
        if(servientregaFields) servientregaFields.style.display = 'none';
        shippingCost = 0;
        marker = null;
    }
    updateCartUI();
}

// ==========================================
// 8. MAPA Y CÁLCULO DE DISTANCIA (CORREGIDO)
// ==========================================
let localCoords = [-2.220962, -79.897079]; 

function initMap() {
    if (map) { map.invalidateSize(); return; } 
    
    map = L.map('map').setView(localCoords, 13);
    setTimeout(() => { map.invalidateSize(); }, 200);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    L.marker(localCoords).addTo(map).bindPopup('<b>SELLO 100</b><br>Origen').openPopup();

    if (typeof L.Control.geocoder !== 'undefined') {
        L.Control.geocoder({
            defaultMarkGeocode: false,
            placeholder: "Busca tu dirección (ej: Durán)...",
            geocoder: L.Control.Geocoder.nominatim({ geocodingQueryParams: { countrycodes: 'ec', limit: 5 } })
        })
        .on('markgeocode', function(e) {
            const latlng = e.geocode.center;
            map.setView(latlng, 16);
            setSingleMarker(latlng);
            calcularDistancia(localCoords, [latlng.lat, latlng.lng]);
            map.closePopup();
        })
        .addTo(map);
    }

    map.on('click', function(e) {
        setSingleMarker(e.latlng);
        calcularDistancia(localCoords, [e.latlng.lat, e.latlng.lng]);
    });
}

// Esta función evita que se creen múltiples marcadores
function setSingleMarker(latlng) {
    if (marker) {
        marker.setLatLng(latlng); // Si ya existe, lo mueve
    } else {
        marker = L.marker(latlng, { draggable: true }).addTo(map); // Si no, lo crea
        marker.on('dragend', function() {
            const pos = marker.getLatLng();
            calcularDistancia(localCoords, [pos.lat, pos.lng]);
        });
    }
}

function calcularDistancia(origen, destino) {
    const R = 6371; 
    const dLat = (destino[0] - origen[0]) * Math.PI / 180;
    const dLon = (destino[1] - origen[1]) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(origen[0] * Math.PI / 180) * Math.cos(destino[0] * Math.PI / 180) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distanciaKm = R * c;

    // Tarifa: $2.00 Base + $0.40 por km
    let costoEnvio = 2.00 + (distanciaKm * 0.40);

    const distEl = document.getElementById('distance-text');
    if(distEl) distEl.innerText = `${distanciaKm.toFixed(1)} km`;
    
    // ESTO ES LO QUE ACTUALIZA EL COSTO DE ENVÍO EN LA CAJA DEL MAPA
    const shipEl = document.getElementById('shipping-cost');
    if(shipEl) shipEl.innerText = `$${costoEnvio.toFixed(2)}`;
    
    shippingCost = costoEnvio;
    updateCartUI(); // Llama a la función para actualizar el resumen de abajo
}

// ==========================================
// 9. CHECKOUT PASO A PASO (PAGO -> DATOS -> WHATSAPP)
// ==========================================
function actualizarCheckoutUI() {
    // Ocultar todos los pasos
    const step1 = document.getElementById('checkout-step-1');
    const step2 = document.getElementById('checkout-step-2');
    const step3 = document.getElementById('checkout-step-3');
    
    if(step1) step1.style.display = 'none';
    if(step2) step2.style.display = 'none';
    if(step3) step3.style.display = 'none';
    
    // Mostrar el paso actual
    const current = document.getElementById(`checkout-step-${checkoutCurrentStep}`);
    if(current) current.style.display = 'block';

    // Actualizar barra de progreso
    for (let i = 1; i <= 3; i++) {
        const step = document.getElementById(`step-${i}`);
        if(step) {
            step.classList.remove('active', 'completed');
            if (i < checkoutCurrentStep) step.classList.add('completed');
            if (i === checkoutCurrentStep) step.classList.add('active');
        }
    }

    // Actualizar botones
    const btnBack = document.getElementById('btn-back');
    const btnNext = document.getElementById('btn-next');
    const btnFinalizar = document.getElementById('btn-finalizar');

    if(btnBack) btnBack.style.display = checkoutCurrentStep > 1 ? 'block' : 'none';
    
    if (checkoutCurrentStep === 3) {
        if(btnNext) btnNext.style.display = 'none';
        if(btnFinalizar) btnFinalizar.style.display = 'block';
        // Calcular total final
        const subtotal = cart.reduce((a, b) => a + b.precio, 0);
        const totalEl = document.getElementById('total-checkout');
        if(totalEl) totalEl.innerText = (subtotal + shippingCost).toFixed(2);
    } else {
        if(btnNext) btnNext.style.display = 'block';
        if(btnFinalizar) btnFinalizar.style.display = 'none';
    }
}

function checkoutStep(direccion) {
    if (direccion === 1) {
        // Validar antes de avanzar
        if (checkoutCurrentStep === 1) {
            const fileInput = document.getElementById('comprobante');
            if (!fileInput || !fileInput.files[0]) return mostrarToast("Sube tu comprobante de pago.", "error");
        }
        if (checkoutCurrentStep === 2) {
            const nombre = document.getElementById('nombre-cliente').value.trim();
            const cedula = document.getElementById('cedula-cliente').value.trim();
            const tel = document.getElementById('telefono-cliente') ? document.getElementById('telefono-cliente').value.trim() : '0000000000';
            if (!nombre || !cedula) return mostrarToast("Completa tus datos personales.", "error");
            
            if (metodoEnvioActual === 'servientrega') {
                const ciudad = document.getElementById('ciudad-envio').value.trim();
                const dir = document.getElementById('direccion-envio').value.trim();
                if (!ciudad || !dir) return mostrarToast("Completa la dirección de Servientrega.", "error");
            }
        }
        checkoutCurrentStep++;
    } else {
        checkoutCurrentStep--;
    }
    actualizarCheckoutUI();
}

function abrirCheckout() {
    if (cart.length === 0) return mostrarToast("Tu carrito está vacío.", "error");
    if (metodoEnvioActual === 'personal' && !marker) return mostrarToast("Selecciona tu ubicación en el mapa.", "error");
    
    document.getElementById('cart-modal').classList.remove('active');
    document.getElementById('checkout-modal').classList.add('active');
    document.body.classList.add('cart-open');
    
    checkoutCurrentStep = 1; // Reiniciar al paso 1
    actualizarCheckoutUI();
}

async function subirComprobante(file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('to_format', 'jpg');
    const response = await fetch('https://cleverutils.com/api/v1/convert', { method: 'POST', body: formData });
    const result = await response.json();
    if (result.data && result.data.output) return result.data.output.url;
    throw new Error('Error subiendo imagen');
}

async function finalizarCompra() {
    const btn = document.getElementById('btn-finalizar');
    const nombre = document.getElementById('nombre-cliente').value.trim();
    const cedula = document.getElementById('cedula-cliente').value.trim();
    const telefono = document.getElementById('telefono-cliente') ? document.getElementById('telefono-cliente').value.trim() : 'No especificado';
    const fileInput = document.getElementById('comprobante');

    btn.innerHTML = 'Subiendo... <i class="fa-solid fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const urlComprobante = await subirComprobante(fileInput.files[0]);
        const subtotal = cart.reduce((acc, item) => acc + item.precio, 0);
        const total = subtotal + shippingCost;
        const numeroWhatsApp = "593962576433"; 

        let mensaje = `*🛒 NUEVO PEDIDO - SELLO 100*\n\n*Cliente:* ${nombre}\n*Cédula:* ${cedula}\n*Teléfono:* ${telefono}\n\n*📦 Productos:*\n`;
        cart.forEach((item, index) => {
            mensaje += `${index + 1}. ${item.nombre} (Talla: ${item.tallaElegida}, Color: ${item.colorElegido}) - $${item.precio.toFixed(2)}\n`;
        });

        mensaje += `\n*Subtotal:* $${subtotal.toFixed(2)}\n*Envío:* $${shippingCost.toFixed(2)}\n*TOTAL PAGADO:* $${total.toFixed(2)}\n\n`;

        // Agregar método de envío
        if (metodoEnvioActual === 'personal') {
            mensaje += `*📍 Entrega Personal:*\nhttps://www.google.com/maps?q=${marker.getLatLng().lat},${marker.getLatLng().lng}\n`;
        } else if (metodoEnvioActual === 'servientrega') {
            const ciudad = document.getElementById('ciudad-envio').value.trim();
            const dir = document.getElementById('direccion-envio').value.trim();
            mensaje += `*🚚 Servientrega:*\nCiudad: ${ciudad}\nDirección: ${dir}\n`;
        } else {
            mensaje += `*🏪 Retiro en Local*\n`;
        }

        mensaje += `\n*🧾 Comprobante de pago:*\n${urlComprobante}`;

        window.open(`https://wa.me/${numeroWhatsApp}?text=${encodeURIComponent(mensaje)}`, '_blank');
        mostrarToast("Pedido enviado con éxito.", "success");

        // Limpiar
        cart = []; saveCart(); updateCartUI();
        document.getElementById('checkout-modal').classList.remove('active');
        document.body.classList.remove('cart-open');
        document.getElementById('nombre-cliente').value = '';
        document.getElementById('cedula-cliente').value = '';
        if(document.getElementById('telefono-cliente')) document.getElementById('telefono-cliente').value = '';
        fileInput.value = '';
        document.getElementById('preview-container').style.display = 'none';
        
        // Resetear método
        cambiarMetodoEnvio('personal');
        const radioPersonal = document.querySelector('input[name="metodo-envio"][value="personal"]');
        if(radioPersonal) radioPersonal.checked = true;

    } catch (error) {
        mostrarToast(`Error: ${error.message}`, "error");
    } finally {
        btn.innerHTML = 'Finalizar y Enviar por WhatsApp <i class="fa-brands fa-whatsapp"></i>';
        btn.disabled = false;
    }
}

// ==========================================
// 10. INICIALIZACIÓN
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    cargarProductosDesdeDB();
    updateCartUI();

    const searchInput = document.getElementById('search-input');
    const filterSelect = document.getElementById('filter-select');
    if (searchInput) searchInput.addEventListener('input', (e) => aplicarFiltros(e.target.value.toLowerCase(), filterSelect ? filterSelect.value : 'todos'));
    if (filterSelect) filterSelect.addEventListener('change', (e) => aplicarFiltros(searchInput ? searchInput.value.toLowerCase() : '', e.target.value));

    const cartBtn = document.getElementById('cart-btn');
    const cartModal = document.getElementById('cart-modal');
    const closeCart = document.getElementById('close-cart');
    const closeCheckout = document.getElementById('close-checkout');
    const closeQuickview = document.getElementById('close-quickview');

    if (cartBtn) {
        cartBtn.addEventListener('click', () => { 
            cartModal.classList.add('active'); 
            document.body.classList.add('cart-open');
            updateCartUI(); 
            // Si el método es personal, inicializar mapa
            if (metodoEnvioActual === 'personal') initMap();
        });
    }
    if (closeCart) closeCart.addEventListener('click', () => { cartModal.classList.remove('active'); document.body.classList.remove('cart-open'); });
    if (closeCheckout) closeCheckout.addEventListener('click', () => { document.getElementById('checkout-modal').classList.remove('active'); document.body.classList.remove('cart-open'); });
    if (closeQuickview) {
        closeQuickview.addEventListener('click', () => {
            if (carouselInterval) clearInterval(carouselInterval);
            document.body.classList.remove('cart-open');
            document.getElementById('quickview-modal').classList.remove('active');
        });
    }

    const fileInput = document.getElementById('comprobante');
    if (fileInput) {
        fileInput.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (ev) => { 
                    document.getElementById('image-preview').src = ev.target.result; 
                    document.getElementById('preview-container').style.display = 'block'; 
                };
                reader.readAsDataURL(file);
            }
        });
    }

    const observer = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('active'); obs.unobserve(entry.target); } });
    }, { threshold: 0.1 });
    document.querySelectorAll('.reveal-up, .reveal-left, .reveal-right').forEach(el => observer.observe(el));
});