import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Barcode, Camera, Check, ImagePlus, Keyboard, Minus, Plus, Receipt, RefreshCw, ScanLine, Save, Search, Trash2 } from 'lucide-react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import './styles.css';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';
const emptyProduct = { barcode: '', name: '', category: '', image_url: '', price: '', stock: '' };

async function api(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || 'Request failed');
  }
  if (res.status === 204) return null;
  return res.json();
}

function money(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function ean13CheckDigit(first12Digits) {
  const sum = first12Digits
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}

function generateCustomBarcode() {
  const base = `20${Date.now().toString().slice(-10)}`;
  return `${base}${ean13CheckDigit(base)}`;
}

function ProductImage({ product, size = 'normal' }) {
  if (product.image_url) {
    return <img className={`productImage ${size}`} src={product.image_url} alt={product.name} />;
  }
  return (
    <div className={`productImage placeholder ${size}`}>
      <ImagePlus size={size === 'small' ? 18 : 24} />
    </div>
  );
}

function App() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [barcode, setBarcode] = useState('');
  const [cart, setCart] = useState([]);
  const [paid, setPaid] = useState('');
  const [message, setMessage] = useState('');
  const [lastScan, setLastScan] = useState(null);
  const [editing, setEditing] = useState(null);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [cameraOpen, setCameraOpen] = useState(false);
  const scannerControlsRef = useRef(null);
  const scanInputRef = useRef(null);
  const scanBufferRef = useRef('');
  const scanTimerRef = useRef(null);
  const photoScanInputRef = useRef(null);
  const videoRef = useRef(null);

  const total = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart],
  );
  const changeDue = Math.max(Number(paid || 0) - total, 0);

  async function loadProducts(query = search) {
    const qs = query ? `?search=${encodeURIComponent(query)}` : '';
    const data = await api(`/products${qs}`);
    setProducts(data);
  }

  useEffect(() => {
    loadProducts().catch((err) => setMessage(err.message));
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      loadProducts(search).catch((err) => setMessage(err.message));
    }, 250);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    function handleScannerKeys(event) {
      const target = event.target;
      const isFormInput =
        target instanceof HTMLElement &&
        target.closest('.productForm, .searchBox, .totals');

      if (isFormInput || event.ctrlKey || event.altKey || event.metaKey) return;

      if (event.key === 'Enter') {
        const code = scanBufferRef.current.trim();
        scanBufferRef.current = '';
        if (code.length >= 4) {
          event.preventDefault();
          scanBarcode(code);
        }
        return;
      }

      if (event.key.length === 1 && /[\w.-]/.test(event.key)) {
        scanBufferRef.current += event.key;
        window.clearTimeout(scanTimerRef.current);
        scanTimerRef.current = window.setTimeout(() => {
          scanBufferRef.current = '';
        }, 120);
      }
    }

    window.addEventListener('keydown', handleScannerKeys);
    return () => window.removeEventListener('keydown', handleScannerKeys);
  }, []);

  function focusScanner() {
    window.setTimeout(() => scanInputRef.current?.focus(), 0);
  }

  function scanFeedback(success) {
    navigator.vibrate?.(success ? 60 : [40, 40, 40]);
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const audio = new AudioContext();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = success ? 880 : 220;
      gain.gain.value = 0.05;
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.08);
    } catch {
      // Audio feedback is optional; some mobile browsers block it.
    }
  }

  async function scanBarcode(code = barcode.trim()) {
    if (!code) return;
    try {
      const product = await api(`/products/barcode/${encodeURIComponent(code)}`);
      addToCart(product);
      setLastScan({ type: 'success', barcode: code, product });
      setBarcode('');
      setMessage(`Added ${product.name}`);
      scanFeedback(true);
      focusScanner();
    } catch (err) {
      setLastScan({ type: 'error', barcode: code });
      setMessage(`Barcode ${code} not found`);
      scanFeedback(false);
      focusScanner();
    }
  }

  function addToCart(product) {
    setCart((current) => {
      const found = current.find((item) => item.id === product.id);
      if (found) {
        return current.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
  }

  function updateQty(productId, amount) {
    setCart((current) =>
      current
        .map((item) =>
          item.id === productId ? { ...item, quantity: Math.max(0, item.quantity + amount) } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  async function checkout() {
    try {
      const sale = await api('/sales', {
        method: 'POST',
        body: JSON.stringify({
          paid: Number(paid || 0),
          items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity })),
        }),
      });
      setCart([]);
      setPaid('');
      setMessage(`Sale #${sale.id} complete. Change: ${money(sale.change_due)}`);
      await loadProducts();
    } catch (err) {
      setMessage(err.message);
    }
  }

  function editProduct(product) {
    setEditing(product.id);
    setProductForm({
      barcode: product.barcode,
      name: product.name,
      category: product.category,
      image_url: product.image_url || '',
      price: product.price,
      stock: product.stock,
    });
  }

  function setFormField(field, value) {
    setProductForm((current) => ({ ...current, [field]: value }));
  }

  function useBarcodeForProduct(code) {
    if (!code) return;
    setEditing(null);
    setFormField('barcode', code);
    setMessage(`Barcode ${code} ready for new product`);
  }

  function fillGeneratedBarcode() {
    const generated = generateCustomBarcode();
    setFormField('barcode', generated);
    setMessage(`Generated barcode ${generated}`);
  }

  function handleImageFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage('Please choose an image file');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setFormField('image_url', String(reader.result));
      setMessage('Product image selected');
    };
    reader.readAsDataURL(file);
  }

  async function saveProduct(event) {
    event.preventDefault();
    const payload = {
      ...productForm,
      price: Number(productForm.price),
      stock: Number(productForm.stock),
    };
    try {
      if (editing) {
        await api(`/products/${editing}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setMessage('Product updated');
      } else {
        await api('/products', { method: 'POST', body: JSON.stringify(payload) });
        setMessage('Product added');
      }
      setEditing(null);
      setProductForm(emptyProduct);
      await loadProducts();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function removeProduct(productId) {
    try {
      await api(`/products/${productId}`, { method: 'DELETE' });
      setProducts((current) => current.filter((product) => product.id !== productId));
      setMessage('Product deleted');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function toggleCamera() {
    if (cameraOpen) {
      scannerControlsRef.current?.stop();
      setCameraOpen(false);
      focusScanner();
      return;
    }

    if (!window.isSecureContext) {
      setMessage('Camera needs HTTPS. Open the secure phone URL, then allow camera permission.');
      focusScanner();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('Camera scanner is blocked by this browser. Allow camera permission or use barcode input.');
      focusScanner();
      return;
    }

    setCameraOpen(true);
    setTimeout(async () => {
      try {
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoRef.current,
          (result) => {
            if (result) {
              scanBarcode(result.getText());
              scannerControlsRef.current?.stop();
              setCameraOpen(false);
            }
          },
        );
        scannerControlsRef.current = controls;
      } catch (err) {
        const reason = err?.name === 'NotAllowedError' ? 'Camera permission denied' : 'Camera scanner could not start';
        setMessage(`${reason}. Allow camera access and try again.`);
        setCameraOpen(false);
        focusScanner();
      }
    }, 100);
  }

  async function scanBarcodeFromPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const imageUrl = URL.createObjectURL(file);
    try {
      setMessage('Reading barcode from photo...');
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(imageUrl);
      await scanBarcode(result.getText());
    } catch (err) {
      setMessage('No barcode found in photo. Try closer, brighter, and keep barcode straight.');
      scanFeedback(false);
    } finally {
      URL.revokeObjectURL(imageUrl);
      focusScanner();
    }
  }

  return (
    <main className="appShell">
      <header className="topbar">
        <div>
          <h1>POS Mart</h1>
          <p>Barcode checkout and product stock control</p>
        </div>
        <button className="iconText" onClick={() => loadProducts()}>
          <RefreshCw size={18} /> Refresh
        </button>
      </header>

      {message && <div className="status">{message}</div>}

      <section className="workspace">
        <div className="checkoutPanel">
          <div className="panelHeader">
            <h2>Cashier</h2>
            <Receipt size={22} />
          </div>

          <div className="barcodeScanner">
            <div className="scannerTitle">
              <div className="scannerBadge">
                <Barcode size={24} />
              </div>
              <div>
                <strong>Barcode Scan</strong>
                <span>{cameraOpen ? 'Camera scanner is active' : 'Ready for scanner input'}</span>
              </div>
            </div>

            {!window.isSecureContext && (
              <div className="cameraWarning">
                Live camera needs HTTPS. Use Scan Photo here, or open https://192.168.0.199:5173
              </div>
            )}

            <button className="scanTarget" type="button" onClick={focusScanner}>
              <div className="scanFrame">
                <span />
                <Barcode size={56} />
                <strong>{barcode || 'Scan product barcode'}</strong>
                <small>Scanner is listening</small>
              </div>
            </button>

            <form
              className="scanRow"
              onSubmit={(event) => {
                event.preventDefault();
                scanBarcode();
              }}
            >
              <Keyboard size={20} />
              <input
                autoFocus
                ref={scanInputRef}
                inputMode="numeric"
                value={barcode}
                onChange={(event) => setBarcode(event.target.value)}
                placeholder="Barcode number"
              />
              <button type="submit">Add</button>
              <button type="button" className={cameraOpen ? 'activeCamera' : 'ghostButton'} onClick={toggleCamera} title="Camera scanner">
                <Camera size={18} />
              </button>
              <button
                type="button"
                className="photoScanButton"
                onClick={() => photoScanInputRef.current?.click()}
                title="Scan barcode from photo"
              >
                <ScanLine size={18} /> Photo
              </button>
              <input
                ref={photoScanInputRef}
                className="hiddenFile"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={scanBarcodeFromPhoto}
              />
            </form>

            <div className="sampleScans">
              {products.slice(0, 3).map((product) => (
                <button key={product.id} type="button" onClick={() => scanBarcode(product.barcode)}>
                  {product.barcode}
                </button>
              ))}
            </div>

            {lastScan && (
              <div className={`scanResult ${lastScan.type}`}>
                {lastScan.type === 'success' ? (
                  <>
                    <Check size={18} />
                    <span>{lastScan.product.name} added to cart</span>
                    <strong>{money(lastScan.product.price)}</strong>
                  </>
                ) : (
                  <>
                    <Barcode size={18} />
                    <span>No product found for {lastScan.barcode}</span>
                    <button type="button" onClick={() => useBarcodeForProduct(lastScan.barcode)}>
                      Create product
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {cameraOpen && (
            <div className="cameraBox">
              <video ref={videoRef} />
              <div className="cameraLine" />
            </div>
          )}

          <div className="cartTable">
            <div className="cartHead">
              <span>Product</span>
              <span>Qty</span>
              <span>Total</span>
            </div>
            {cart.length === 0 ? (
              <div className="empty">No items scanned</div>
            ) : (
              cart.map((item) => (
                <div className="cartLine" key={item.id}>
                  <div>
                    <ProductImage product={item} size="small" />
                    <div>
                      <strong>{item.name}</strong>
                      <small>{item.barcode}</small>
                    </div>
                  </div>
                  <div className="qtyControls">
                    <button onClick={() => updateQty(item.id, -1)} title="Decrease quantity">
                      <Minus size={16} />
                    </button>
                    <span>{item.quantity}</span>
                    <button onClick={() => updateQty(item.id, 1)} title="Increase quantity">
                      <Plus size={16} />
                    </button>
                  </div>
                  <strong>{money(item.price * item.quantity)}</strong>
                </div>
              ))
            )}
          </div>

          <div className="totals">
            <div><span>Total</span><strong>{money(total)}</strong></div>
            <label>
              Paid
              <input value={paid} onChange={(event) => setPaid(event.target.value)} type="number" min="0" step="0.01" />
            </label>
            <div><span>Change</span><strong>{money(changeDue)}</strong></div>
            <button className="checkoutButton" disabled={!cart.length} onClick={checkout}>
              <Check size={18} /> Checkout
            </button>
          </div>
        </div>

        <div className="inventoryPanel">
          <div className="panelHeader">
            <div>
              <h2>{editing ? 'Edit Product' : 'Add Product'}</h2>
              <p>Create product with custom barcode</p>
            </div>
            <div className="searchBox">
              <Search size={17} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search inventory" />
            </div>
          </div>

          <form className="productForm" onSubmit={saveProduct}>
            <label className="barcodeField">
              Barcode
              <div>
                <input
                  value={productForm.barcode}
                  onChange={(event) => setFormField('barcode', event.target.value)}
                  placeholder="Custom barcode"
                  inputMode="numeric"
                  required
                />
                <button type="button" onClick={fillGeneratedBarcode}>
                  Generate
                </button>
              </div>
            </label>
            <label>
              Name
              <input
                value={productForm.name}
                onChange={(event) => setFormField('name', event.target.value)}
                placeholder="Product name"
                required
              />
            </label>
            <label>
              Category
              <input
                value={productForm.category}
                onChange={(event) => setFormField('category', event.target.value)}
                placeholder="Category"
              />
            </label>
            <label className="imageField">
              Image
              <div>
                <input
                  value={productForm.image_url}
                  onChange={(event) => setFormField('image_url', event.target.value)}
                  placeholder="Image URL"
                />
                <label className="uploadButton">
                  <ImagePlus size={16} />
                  <input type="file" accept="image/*" onChange={handleImageFile} />
                </label>
              </div>
            </label>
            {productForm.image_url && (
              <div className="imagePreview">
                <img src={productForm.image_url} alt="Product preview" />
                <button type="button" onClick={() => setFormField('image_url', '')}>
                  Remove
                </button>
              </div>
            )}
            <label>
              Price
              <input
                value={productForm.price}
                onChange={(event) => setFormField('price', event.target.value)}
                placeholder="0.00"
                type="number"
                min="0"
                step="0.01"
                required
              />
            </label>
            <label>
              Stock
              <input
                value={productForm.stock}
                onChange={(event) => setFormField('stock', event.target.value)}
                placeholder="0"
                type="number"
                min="0"
                required
              />
            </label>
            <button className="iconText" type="submit">
              <Save size={17} /> {editing ? 'Update' : 'Add'}
            </button>
            {editing && (
              <button
                className="cancelButton"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setProductForm(emptyProduct);
                }}
              >
                Cancel
              </button>
            )}
          </form>

          <div className="productList">
            {products.map((product) => (
              <article className="productCard" key={product.id}>
                <ProductImage product={product} />
                <button className="productMain" onClick={() => addToCart(product)}>
                  <strong>{product.name}</strong>
                  <span>{product.barcode}</span>
                  <small>{product.category || 'General'} / Stock {product.stock}</small>
                </button>
                <div className="productActions">
                  <strong>{money(product.price)}</strong>
                  <button onClick={() => editProduct(product)}>Edit</button>
                  <button className="dangerButton" onClick={() => removeProduct(product.id)} title="Delete product">
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
