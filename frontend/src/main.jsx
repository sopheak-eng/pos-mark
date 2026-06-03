import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle,
  Barcode,
  Camera,
  Check,
  CreditCard,
  Download,
  FileText,
  ImagePlus,
  Keyboard,
  LayoutDashboard,
  Mail,
  Minus,
  Package,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Settings,
  Shield,
  ShoppingCart,
  Store,
  Trash2,
  Truck,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import './styles.css';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';
const LOW_STOCK = 10;

const emptyProduct = {
  barcode: '',
  sku: '',
  name: '',
  category: '',
  supplier_id: '',
  image_url: '',
  cost_price: '',
  price: '',
  stock: '',
};

const emptyCustomer = { name: '', phone: '', email: '', loyalty_points: 0, debt_credit: 0 };
const emptySupplier = { name: '', phone: '', email: '', address: '' };
const defaultSettings = {
  shop_name: 'POS Mart',
  currency: '$',
  tax_rate: '5',
  receipt_footer: 'Thank you for shopping with us.',
};

const roles = {
  admin: ['dashboard', 'pos', 'products', 'inventory', 'customers', 'suppliers', 'reports', 'settings'],
  manager: ['dashboard', 'pos', 'products', 'inventory', 'customers', 'suppliers', 'reports'],
  cashier: ['dashboard', 'pos', 'customers'],
};

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'Sales (POS)', icon: ShoppingCart },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: FileText },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'reports', label: 'Reports', icon: Receipt },
  { id: 'settings', label: 'Settings', icon: Settings },
];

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

function money(value, currency = '$') {
  return `${currency}${Number(value || 0).toFixed(2)}`;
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

function normalizeBarcode(value) {
  return String(value || '').replace(/[\s.-]+/g, '').trim();
}

function stockTone(stock) {
  if (stock <= 0) return 'out';
  if (stock <= LOW_STOCK) return 'low';
  return 'ok';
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
  const [activeView, setActiveView] = useState('dashboard');
  const [role, setRole] = useState(localStorage.getItem('posRole') || '');
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [sales, setSales] = useState([]);
  const [movements, setMovements] = useState([]);
  const [reports, setReports] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [settings, setSettings] = useState(defaultSettings);
  const [search, setSearch] = useState('');
  const [barcode, setBarcode] = useState('');
  const [cart, setCart] = useState([]);
  const [paid, setPaid] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [customerId, setCustomerId] = useState('');
  const [lastReceipt, setLastReceipt] = useState(null);
  const [toast, setToast] = useState(null);
  const [connected, setConnected] = useState(true);
  const [lastScan, setLastScan] = useState(null);
  const [editing, setEditing] = useState(null);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [customerForm, setCustomerForm] = useState(emptyCustomer);
  const [supplierForm, setSupplierForm] = useState(emptySupplier);
  const [stockForm, setStockForm] = useState({ product_id: '', movement_type: 'in', quantity: '', note: '' });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraDevices, setCameraDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraStatus, setCameraStatus] = useState('');
  const scannerControlsRef = useRef(null);
  const cameraRunRef = useRef(0);
  const scanInputRef = useRef(null);
  const productBarcodeInputRef = useRef(null);
  const scanBufferRef = useRef('');
  const scanTimerRef = useRef(null);
  const photoScanInputRef = useRef(null);
  const videoRef = useRef(null);

  const currency = settings.currency || '$';
  const taxRate = Number(settings.tax_rate || 0);
  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.quantity, 0), [cart]);
  const discountAmount = Math.min(Number(discount || 0), subtotal);
  const taxAmount = Math.max(subtotal - discountAmount, 0) * (taxRate / 100);
  const total = Math.max(subtotal - discountAmount + taxAmount, 0);
  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const changeDue = Math.max(Number(paid || 0) - total, 0);
  const shortBy = Math.max(total - Number(paid || 0), 0);
  const lowStock = useMemo(() => products.filter((product) => product.stock <= LOW_STOCK), [products]);
  const allowedViews = roles[role] || [];

  function notify(text, type = 'info') {
    setToast(text ? { text, type } : null);
  }

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  async function loadAll(query = search) {
    const qs = query ? `?search=${encodeURIComponent(query)}` : '';
    try {
      const [productData, customerData, supplierData, salesData, dashboardData, settingsData, movementData, reportData] =
        await Promise.all([
          api(`/products${qs}`),
          api('/customers'),
          api('/suppliers'),
          api('/sales?limit=20'),
          api('/dashboard'),
          api('/settings'),
          api('/inventory/movements?limit=40'),
          api('/reports'),
        ]);
      setProducts(productData);
      setCustomers(customerData);
      setSuppliers(supplierData);
      setSales(salesData);
      setDashboard(dashboardData);
      setSettings({ ...defaultSettings, ...settingsData });
      setMovements(movementData);
      setReports(reportData);
      setConnected(true);
    } catch (err) {
      setConnected(false);
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    if (role) loadAll();
  }, [role]);

  useEffect(() => {
    if (!role) return undefined;
    const id = setTimeout(() => loadAll(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    if (!role) return undefined;

    function clearScanBuffer() {
      scanBufferRef.current = '';
      window.clearTimeout(scanTimerRef.current);
    }

    function finishScannerInput() {
      const code = scanBufferRef.current.trim();
      clearScanBuffer();
      if (code.length < 4) return false;

      if (activeView === 'products') {
        setFormField('barcode', code);
        productBarcodeInputRef.current?.focus();
        notify(`Barcode ${code} ready for product`, 'success');
        return true;
      }

      scanBarcode(code);
      return true;
    }

    function handleScannerKeys(event) {
      const target = event.target;
      const isBlockedInput =
        target instanceof HTMLElement &&
        target.closest('.searchBox, .totals, .dataForm, .loginPanel, .settingsGrid');
      const isProductFormInput = target instanceof HTMLElement && target.closest('.productForm');
      const isProductBarcodeInput = target instanceof HTMLElement && target === productBarcodeInputRef.current;
      const canCaptureProductBarcode =
        activeView === 'products' && (!isProductFormInput || isProductBarcodeInput);

      if (
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        isBlockedInput ||
        (activeView !== 'pos' && !canCaptureProductBarcode)
      ) {
        return;
      }

      if (event.key === 'Enter') {
        if (finishScannerInput()) {
          event.preventDefault();
        }
        return;
      }

      if (event.key.length === 1 && /[\w.-]/.test(event.key)) {
        if (canCaptureProductBarcode) event.preventDefault();
        scanBufferRef.current += event.key;
        window.clearTimeout(scanTimerRef.current);
        scanTimerRef.current = window.setTimeout(() => {
          if (canCaptureProductBarcode) {
            finishScannerInput();
            return;
          }
          clearScanBuffer();
        }, 250);
      }
    }

    window.addEventListener('keydown', handleScannerKeys);
    return () => {
      window.removeEventListener('keydown', handleScannerKeys);
      window.clearTimeout(scanTimerRef.current);
    };
  }, [activeView, role]);

  useEffect(() => () => releaseCameraResources(), []);

  function login(selectedRole) {
    localStorage.setItem('posRole', selectedRole);
    setRole(selectedRole);
    setActiveView('dashboard');
  }

  function logout() {
    localStorage.removeItem('posRole');
    setRole('');
    setCart([]);
    setLastReceipt(null);
  }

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
      // Feedback is optional.
    }
  }

  async function scanBarcode(code = barcode.trim()) {
    const cleanCode = normalizeBarcode(code);
    if (!cleanCode) return;
    try {
      const product = await api(`/products/barcode/${encodeURIComponent(cleanCode)}`);
      addToCart(product);
      setLastScan({ type: 'success', barcode: cleanCode, product });
      setBarcode('');
      notify(`Added ${product.name}`, 'success');
      scanFeedback(true);
      focusScanner();
    } catch {
      setLastScan({ type: 'error', barcode: cleanCode });
      notify(`Barcode ${cleanCode} not found`, 'error');
      scanFeedback(false);
      focusScanner();
    }
  }

  function addToCart(product) {
    if (product.stock <= 0) {
      notify(`${product.name} is out of stock`, 'error');
      return;
    }
    setCart((current) => {
      const found = current.find((item) => item.id === product.id);
      if (found) {
        if (found.quantity >= product.stock) {
          notify(`Only ${product.stock} in stock`, 'error');
          return current;
        }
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
        .map((item) => {
          if (item.id !== productId) return item;
          const next = Math.max(0, Math.min(item.stock, item.quantity + amount));
          return { ...item, quantity: next };
        })
        .filter((item) => item.quantity > 0),
    );
  }

  function clearCart() {
    setCart([]);
    setPaid('');
    setDiscount('0');
    setCustomerId('');
  }

  async function checkout() {
    try {
      const sale = await api('/sales', {
        method: 'POST',
        body: JSON.stringify({
          paid: Number(paid || 0),
          discount: Number(discount || 0),
          tax_rate: taxRate,
          payment_method: paymentMethod,
          customer_id: customerId ? Number(customerId) : null,
          items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity })),
        }),
      });
      setLastReceipt(sale);
      clearCart();
      notify(`Sale #${sale.id} complete. Change: ${money(sale.change_due, currency)}`, 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function receiptText(sale) {
    const lines = [
      settings.shop_name,
      `Receipt #${sale.id}`,
      sale.created_at || new Date().toLocaleString(),
      '',
      ...sale.items.map((item) => `${item.name} x${item.quantity} ${money(item.line_total, currency)}`),
      '',
      `Subtotal: ${money(sale.subtotal, currency)}`,
      `Discount: ${money(sale.discount, currency)}`,
      `Tax: ${money(sale.tax, currency)}`,
      `Total: ${money(sale.total, currency)}`,
      `Paid: ${money(sale.paid, currency)}`,
      `Change: ${money(sale.change_due, currency)}`,
      `Payment: ${sale.payment_method}`,
      '',
      settings.receipt_footer,
    ];
    return lines.join('\n');
  }

  function printReceipt() {
    if (!lastReceipt) return;
    const win = window.open('', '_blank', 'width=420,height=640');
    win.document.write(`<pre style="font:14px monospace;white-space:pre-wrap">${receiptText(lastReceipt)}</pre>`);
    win.document.close();
    win.print();
  }

  function downloadReceipt() {
    if (!lastReceipt) return;
    const blob = new Blob([receiptText(lastReceipt)], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `receipt-${lastReceipt.id}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function shareReceipt(channel) {
    if (!lastReceipt) return;
    const text = encodeURIComponent(receiptText(lastReceipt));
    if (channel === 'email') window.location.href = `mailto:?subject=Receipt ${lastReceipt.id}&body=${text}`;
    if (channel === 'telegram') window.open(`https://t.me/share/url?text=${text}`, '_blank');
    if (channel === 'whatsapp') window.open(`https://wa.me/?text=${text}`, '_blank');
  }

  function releaseCameraResources() {
    try {
      scannerControlsRef.current?.stop();
    } catch {
      // The browser may already have closed the stream.
    }
    scannerControlsRef.current = null;
    const stream = videoRef.current?.srcObject;
    if (stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
  }

  function stopCamera(refocus = true) {
    cameraRunRef.current += 1;
    releaseCameraResources();
    setCameraOpen(false);
    setCameraStatus('');
    if (refocus) focusScanner();
  }

  function chooseBackCamera(devices) {
    return devices.find((device) => /back|rear|environment|world|wide/i.test(device.label)) || devices[0];
  }

  async function loadCameraDevices(preferredId = '') {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter((device) => device.kind === 'videoinput');
    setCameraDevices(videoDevices);
    const selected =
      videoDevices.find((device) => device.deviceId === preferredId) ||
      chooseBackCamera(videoDevices);
    if (selected) setSelectedCameraId(selected.deviceId);
    return selected?.deviceId || '';
  }

  async function startCamera(deviceId = selectedCameraId) {
    if (!window.isSecureContext) {
      notify('Camera needs HTTPS. Use Scan Photo or run Vite with VITE_HTTPS=1.', 'error');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      notify('This browser does not allow camera access here. Use HTTPS or Scan Photo.', 'error');
      return;
    }

    const runId = cameraRunRef.current + 1;
    cameraRunRef.current = runId;
    releaseCameraResources();
    setCameraOpen(true);
    setCameraStatus('Starting camera...');
    setTimeout(async () => {
      if (cameraRunRef.current !== runId) return;
      try {
        const reader = new BrowserMultiFormatReader();
        const constraints = {
          video: deviceId
            ? {
                deviceId: { exact: deviceId },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              },
          audio: false,
        };
        scannerControlsRef.current = await reader.decodeFromConstraints(
          constraints,
          videoRef.current,
          (result) => {
            if (result) {
              scanBarcode(result.getText());
              stopCamera(false);
            }
          },
        );
        if (cameraRunRef.current !== runId) {
          releaseCameraResources();
          return;
        }
        const activeDeviceId = await loadCameraDevices(deviceId);
        setCameraStatus(activeDeviceId ? 'Point barcode at the green line' : 'Camera active');
      } catch (err) {
        const name = err?.name || 'CameraError';
        const message = err?.message ? `: ${err.message}` : '';
        const tips = {
          NotAllowedError: 'Allow camera permission in the browser and try again.',
          NotFoundError: 'No camera was found on this device.',
          NotReadableError: 'The camera is already in use by another app.',
          OverconstrainedError: 'This camera does not support the requested mode.',
          SecurityError: 'Open the HTTPS phone URL and accept the certificate warning.',
        };
        notify(`${tips[name] || `Camera scanner could not start (${name}${message}).`}`, 'error');
        stopCamera();
      }
    }, 100);
  }

  async function toggleCamera() {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    await startCamera();
  }

  async function switchCamera() {
    const devices = cameraDevices.length ? cameraDevices : await navigator.mediaDevices.enumerateDevices().then((items) => items.filter((item) => item.kind === 'videoinput'));
    if (devices.length <= 1) {
      notify('Only one camera was found on this device', 'info');
      return;
    }
    const currentIndex = Math.max(0, devices.findIndex((device) => device.deviceId === selectedCameraId));
    const nextDevice = devices[(currentIndex + 1) % devices.length];
    setSelectedCameraId(nextDevice.deviceId);
    setCameraStatus(`Switching to ${nextDevice.label || 'next camera'}...`);
    await startCamera(nextDevice.deviceId);
  }

  async function scanBarcodeFromPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(imageUrl);
      await scanBarcode(result.getText());
    } catch {
      notify('No barcode found in photo', 'error');
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  function editProduct(product) {
    setEditing(product.id);
    setProductForm({
      barcode: product.barcode,
      sku: product.sku || '',
      name: product.name,
      category: product.category,
      supplier_id: product.supplier_id || '',
      image_url: product.image_url || '',
      cost_price: product.cost_price,
      price: product.price,
      stock: product.stock,
    });
    setActiveView('products');
  }

  function setFormField(field, value) {
    setProductForm((current) => ({ ...current, [field]: value }));
  }

  function handleImageFile(event) {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => setFormField('image_url', String(reader.result));
    reader.readAsDataURL(file);
  }

  async function saveProduct(event) {
    event.preventDefault();
    const payload = {
      ...productForm,
      supplier_id: productForm.supplier_id ? Number(productForm.supplier_id) : null,
      cost_price: Number(productForm.cost_price || 0),
      price: Number(productForm.price || 0),
      stock: Number(productForm.stock || 0),
    };
    try {
      if (editing) {
        await api(`/products/${editing}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Product updated', 'success');
      } else {
        await api('/products', { method: 'POST', body: JSON.stringify(payload) });
        notify('Product added', 'success');
      }
      setEditing(null);
      setProductForm(emptyProduct);
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function removeProduct(productId) {
    try {
      await api(`/products/${productId}`, { method: 'DELETE' });
      notify('Product deleted', 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function saveCustomer(event) {
    event.preventDefault();
    try {
      await api('/customers', { method: 'POST', body: JSON.stringify(customerForm) });
      setCustomerForm(emptyCustomer);
      notify('Customer added', 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function saveSupplier(event) {
    event.preventDefault();
    try {
      await api('/suppliers', { method: 'POST', body: JSON.stringify(supplierForm) });
      setSupplierForm(emptySupplier);
      notify('Supplier added', 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function saveMovement(event) {
    event.preventDefault();
    try {
      await api('/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          ...stockForm,
          product_id: Number(stockForm.product_id),
          quantity: Number(stockForm.quantity),
        }),
      });
      setStockForm({ product_id: '', movement_type: 'in', quantity: '', note: '' });
      notify('Stock updated', 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    try {
      const data = await api('/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...settings, tax_rate: Number(settings.tax_rate || 0) }),
      });
      setSettings(data);
      notify('Settings saved', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (!role) {
    return (
      <main className="loginShell">
        <section className="loginPanel">
          <div className="brandMark"><Store size={26} /></div>
          <h1>POS Mart</h1>
          <p>Choose a role to open the POS workspace.</p>
          <div className="roleGrid">
            {Object.keys(roles).map((name) => (
              <button key={name} onClick={() => login(name)}>
                <Shield size={20} />
                <strong>{name[0].toUpperCase() + name.slice(1)}</strong>
                <span>{roles[name].length} modules</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="appShell enhanced">
      <header className="topbar">
        <div className="brand">
          <div className="brandMark"><Store size={24} /></div>
          <div>
            <h1>{settings.shop_name || 'POS Mart'}</h1>
            <p>Smart POS, barcode checkout, inventory, customers, and reports</p>
          </div>
        </div>
        <div className="topbarRight">
          <span className={`connBadge ${connected ? 'online' : 'offline'}`}>
            <span className="dot" />
            {connected ? 'Connected' : 'Offline'}
          </span>
          <span className="statChip"><User size={15} /> {role}</span>
          <span className="statChip"><Package size={15} /> {products.length} items</span>
          {lowStock.length > 0 && <span className="statChip warn"><AlertTriangle size={15} /> {lowStock.length} low</span>}
          <button className="iconText ghost" onClick={() => loadAll()}><RefreshCw size={18} /> Refresh</button>
          <button className="iconText ghost" onClick={logout}>Logout</button>
        </div>
      </header>

      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          <span className="toastIcon">{toast.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}</span>
          <span className="toastText">{toast.text}</span>
          <button className="toastClose" onClick={() => setToast(null)} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <div className="moduleShell">
        <aside className="sideNav">
          {navItems.filter((item) => allowedViews.includes(item.id)).map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={activeView === item.id ? 'active' : ''} onClick={() => setActiveView(item.id)}>
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <section className="moduleContent">
          {activeView === 'dashboard' && (
            <DashboardView
              dashboard={dashboard}
              lowStock={lowStock}
              sales={sales}
              currency={currency}
              onOpenPOS={() => setActiveView('pos')}
            />
          )}
          {activeView === 'pos' && renderPOS()}
          {activeView === 'products' && renderProducts()}
          {activeView === 'inventory' && renderInventory()}
          {activeView === 'customers' && renderCustomers()}
          {activeView === 'suppliers' && renderSuppliers()}
          {activeView === 'reports' && <ReportsView reports={reports} currency={currency} />}
          {activeView === 'settings' && renderSettings()}
        </section>
      </div>
    </main>
  );

  function renderPOS() {
    return (
      <section className="workspace">
        <div className="checkoutPanel">
          <div className="panelHeader">
            <div className="panelTitle">
              <span className="panelIcon"><Receipt size={18} /></span>
              <div><h2>Sales Checkout</h2><p>Scan barcode, apply discount, tax, and payment</p></div>
            </div>
            <span className="cartBadge"><ShoppingCart size={15} /> {cartCount}</span>
          </div>

          <div className="barcodeScanner">
            <div className="scannerTitle">
              <div className="scannerBadge"><Barcode size={24} /></div>
              <div><strong>Barcode Scan</strong><span>{cameraOpen ? 'Camera scanner is active' : 'Ready for scanner input'}</span></div>
            </div>
            <button className="scanTarget" type="button" onClick={focusScanner}>
              <div className="scanFrame">
                <span />
                <Barcode size={56} />
                <strong>{barcode || 'Scan product barcode'}</strong>
                <small>Find product automatically and add it to cart</small>
              </div>
            </button>
            <form className="scanRow" onSubmit={(event) => { event.preventDefault(); scanBarcode(); }}>
              <Keyboard size={20} />
              <input ref={scanInputRef} value={barcode} onChange={(event) => setBarcode(event.target.value)} placeholder="Barcode number" />
              <div className="scanActions">
                <button type="submit">Add</button>
                <button type="button" className={cameraOpen ? 'activeCamera' : 'ghostButton'} onClick={toggleCamera} title="Camera scanner"><Camera size={18} /> Scan with camera</button>
                <button type="button" className="photoScanButton" onClick={() => photoScanInputRef.current?.click()} title="Scan photo"><ScanLine size={18} /> Photo</button>
              </div>
              <input ref={photoScanInputRef} className="hiddenFile" type="file" accept="image/*" capture="environment" onChange={scanBarcodeFromPhoto} />
            </form>
            <div className="sampleScans">
              <span className="sampleLabel">Try:</span>
              {products.slice(0, 3).map((product) => <button key={product.id} type="button" onClick={() => scanBarcode(product.barcode)}>{product.barcode}</button>)}
            </div>
            {lastScan && (
              <div className={`scanResult ${lastScan.type}`}>
                {lastScan.type === 'success' ? (
                  <><Check size={18} /><span>{lastScan.product.name} added</span><strong>{money(lastScan.product.price, currency)}</strong></>
                ) : (
                  <><Barcode size={18} /><span>No product found for {lastScan.barcode}</span><button type="button" onClick={() => { setProductForm({ ...emptyProduct, barcode: lastScan.barcode }); setActiveView('products'); }}>Create product</button></>
                )}
              </div>
            )}
          </div>

          {cameraOpen && (
            <div className="cameraModalBackdrop" role="dialog" aria-modal="true" aria-label="Scan barcode with camera">
              <div className="cameraModal">
                <div className="cameraModalHeader">
                  <strong><Camera size={16} /> Scan barcode with camera</strong>
                  <button type="button" onClick={() => stopCamera()} aria-label="Close camera scanner"><X size={20} /></button>
                </div>
                <div className="cameraPreview">
                  <video ref={videoRef} muted playsInline />
                  <div className="cameraAim">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="cameraLine" />
                  {cameraStatus !== 'Point barcode at the green line' && (
                    <div className="cameraLoading">
                      <RefreshCw size={22} />
                      <strong>{cameraStatus || 'Starting camera...'}</strong>
                    </div>
                  )}
                </div>
                <p className="cameraHelp">Aim the camera at the barcode. Hold steady - detection runs automatically. If it does not lock, press "Scan now".</p>
                <div className="cameraPrimaryActions">
                  <button type="button" onClick={() => startCamera(selectedCameraId)}><ScanLine size={16} /> Scan now</button>
                  <button type="button" onClick={() => { stopCamera(); focusScanner(); }}><Keyboard size={16} /> Type code</button>
                </div>
                <div className="cameraModalFooter">
                  <button type="button" className="switchCameraButton" onClick={switchCamera} disabled={cameraDevices.length <= 1}><RefreshCw size={16} /> Switch camera</button>
                  <button type="button" className="cancelCameraButton" onClick={() => stopCamera()}>Cancel</button>
                </div>
              </div>
            </div>
          )}
          {renderCart()}
        </div>

        <div className="paymentPanel">
          <div className="panelHeader">
            <div className="panelTitle">
              <span className="panelIcon"><Wallet size={18} /></span>
              <div><h2>Payment</h2><p>Cash, card, QR, or split payment</p></div>
            </div>
          </div>
          <div className="totals">
            <label>
              <span className="payLabel"><Users size={15} /> Customer</span>
              <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                <option value="">Walk-in customer</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
              </select>
            </label>
            <div className="paymentMethods">
              {[
                ['cash', Wallet, 'Cash'],
                ['card', CreditCard, 'Card'],
                ['qr', QrCode, 'QR'],
                ['split', Receipt, 'Split'],
              ].map(([id, Icon, label]) => (
                <button key={id} className={paymentMethod === id ? 'active' : ''} onClick={() => setPaymentMethod(id)} type="button">
                  <Icon size={17} /> {label}
                </button>
              ))}
            </div>
            <label>
              <span className="payLabel">Discount</span>
              <input value={discount} onChange={(event) => setDiscount(event.target.value)} type="number" min="0" step="0.01" />
            </label>
            <label>
              <span className="payLabel"><Wallet size={15} /> Amount paid</span>
              <input value={paid} onChange={(event) => setPaid(event.target.value)} type="number" min="0" step="0.01" placeholder="0.00" />
            </label>
            <div className="quickCash">
              <button type="button" onClick={() => setPaid(total.toFixed(2))} disabled={!cart.length}>Exact</button>
              {[5, 10, 20, 50].map((amount) => <button key={amount} type="button" onClick={() => setPaid(String(amount))}>{money(amount, currency)}</button>)}
            </div>
            <div className="summaryBox">
              <div><span>Subtotal</span><strong>{money(subtotal, currency)}</strong></div>
              <div><span>Discount</span><strong>{money(discountAmount, currency)}</strong></div>
              <div><span>Tax ({taxRate}%)</span><strong>{money(taxAmount, currency)}</strong></div>
              <div className="grand"><span>Total</span><strong>{money(total, currency)}</strong></div>
            </div>
            <div className={`totalRow change ${shortBy > 0 && Number(paid) > 0 ? 'short' : ''}`}>
              <span>{shortBy > 0 && Number(paid) > 0 ? 'Short by' : 'Change due'}</span>
              <strong>{money(shortBy > 0 && Number(paid) > 0 ? shortBy : changeDue, currency)}</strong>
            </div>
            <button className="checkoutButton" disabled={!cart.length} onClick={checkout}><Check size={18} /> Complete payment</button>
          </div>
          {lastReceipt && <ReceiptActions sale={lastReceipt} text={receiptText(lastReceipt)} onPrint={printReceipt} onDownload={downloadReceipt} onShare={shareReceipt} />}
        </div>
      </section>
    );
  }

  function renderCart() {
    return (
      <div className="cartTable">
        <div className="cartHead"><span>Product</span><span>Qty</span><span>Total</span></div>
        {cart.length === 0 ? (
          <div className="empty"><ShoppingCart size={28} /><strong>Cart is empty</strong><small>Scan a barcode or tap a product to begin</small></div>
        ) : (
          cart.map((item) => (
            <div className="cartLine" key={item.id}>
              <div><ProductImage product={item} size="small" /><div><strong>{item.name}</strong><small>{item.barcode} | Stock {item.stock}</small></div></div>
              <div className="qtyControls">
                <button onClick={() => updateQty(item.id, -1)} title="Decrease quantity"><Minus size={16} /></button>
                <span>{item.quantity}</span>
                <button onClick={() => updateQty(item.id, 1)} title="Increase quantity"><Plus size={16} /></button>
              </div>
              <div className="lineEnd">
                <strong>{money(item.price * item.quantity, currency)}</strong>
                <button className="lineRemove" onClick={() => setCart((current) => current.filter((cartItem) => cartItem.id !== item.id))} title="Remove item"><Trash2 size={15} /></button>
              </div>
            </div>
          ))
        )}
        {cart.length > 0 && <button className="clearCart" type="button" onClick={clearCart}><Trash2 size={15} /> Clear cart</button>}
      </div>
    );
  }

  function renderProducts() {
    return (
      <div className="inventoryPanel widePanel">
        <div className="panelHeader">
          <div className="panelTitle"><span className="panelIcon"><Package size={18} /></span><div><h2>{editing ? 'Edit Product' : 'Product Management'}</h2><p>Name, image, price, SKU, barcode, category, and supplier</p></div></div>
          <div className="searchBox"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products" />{search && <button type="button" className="searchClear" onClick={() => setSearch('')}><X size={15} /></button>}</div>
        </div>
        <form className="productForm productFormExpanded" onSubmit={saveProduct}>
          <label className="barcodeField">Barcode<div><input ref={productBarcodeInputRef} value={productForm.barcode} onChange={(event) => setFormField('barcode', event.target.value)} placeholder="Scan or enter barcode" required /><button type="button" onClick={() => setFormField('barcode', generateCustomBarcode())}>Generate</button></div></label>
          <label>SKU<input value={productForm.sku} onChange={(event) => setFormField('sku', event.target.value)} placeholder="SKU" /></label>
          <label>Name<input value={productForm.name} onChange={(event) => setFormField('name', event.target.value)} required /></label>
          <label>Category<input value={productForm.category} onChange={(event) => setFormField('category', event.target.value)} /></label>
          <label>Supplier<select value={productForm.supplier_id} onChange={(event) => setFormField('supplier_id', event.target.value)}><option value="">No supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
          <label>Cost<input value={productForm.cost_price} onChange={(event) => setFormField('cost_price', event.target.value)} type="number" min="0" step="0.01" /></label>
          <label>Price<input value={productForm.price} onChange={(event) => setFormField('price', event.target.value)} type="number" min="0" step="0.01" required /></label>
          <label>Stock<input value={productForm.stock} onChange={(event) => setFormField('stock', event.target.value)} type="number" min="0" required /></label>
          <label className="imageField">Image<div><input value={productForm.image_url} onChange={(event) => setFormField('image_url', event.target.value)} placeholder="Image URL" /><label className="uploadButton"><ImagePlus size={16} /><input type="file" accept="image/*" onChange={handleImageFile} /></label></div></label>
          <button className="iconText" type="submit">{editing ? 'Update' : 'Add'}</button>
          {editing && <button className="cancelButton" type="button" onClick={() => { setEditing(null); setProductForm(emptyProduct); }}>Cancel</button>}
        </form>
        <ProductList products={products} suppliers={suppliers} currency={currency} onAdd={addToCart} onEdit={editProduct} onDelete={removeProduct} />
      </div>
    );
  }

  function renderInventory() {
    return (
      <div className="gridTwo">
        <Panel icon={FileText} title="Stock In / Stock Out" subtitle="Record stock movement and keep history">
          <form className="dataForm" onSubmit={saveMovement}>
            <label>Product<select value={stockForm.product_id} onChange={(event) => setStockForm({ ...stockForm, product_id: event.target.value })} required><option value="">Choose product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.stock})</option>)}</select></label>
            <label>Type<select value={stockForm.movement_type} onChange={(event) => setStockForm({ ...stockForm, movement_type: event.target.value })}><option value="in">Stock in</option><option value="out">Stock out</option></select></label>
            <label>Quantity<input value={stockForm.quantity} onChange={(event) => setStockForm({ ...stockForm, quantity: event.target.value })} type="number" min="1" required /></label>
            <label>Note<input value={stockForm.note} onChange={(event) => setStockForm({ ...stockForm, note: event.target.value })} placeholder="Purchase order, damage, adjustment" /></label>
            <button className="iconText" type="submit">Save movement</button>
          </form>
        </Panel>
        <Panel icon={AlertTriangle} title="Low Stock Warnings" subtitle="Products at or below reorder level">
          <DataList rows={lowStock} empty="No low-stock products" render={(product) => <><strong>{product.name}</strong><span>Stock {product.stock} | {money(product.price, currency)}</span></>} />
        </Panel>
        <Panel icon={Receipt} title="Stock History" subtitle="Automatic sale reductions and manual stock changes" wide>
          <DataList rows={movements} empty="No stock history yet" render={(row) => <><strong>{row.product_name}</strong><span>{row.movement_type.toUpperCase()} x{row.quantity} | {row.note || 'No note'} | {row.created_at}</span></>} />
        </Panel>
      </div>
    );
  }

  function renderCustomers() {
    return (
      <div className="gridTwo">
        <Panel icon={Users} title="Customer Management" subtitle="Customer info, purchase history, loyalty, debt and credit">
          <form className="dataForm" onSubmit={saveCustomer}>
            <label>Name<input value={customerForm.name} onChange={(event) => setCustomerForm({ ...customerForm, name: event.target.value })} required /></label>
            <label>Phone<input value={customerForm.phone} onChange={(event) => setCustomerForm({ ...customerForm, phone: event.target.value })} /></label>
            <label>Email<input value={customerForm.email} onChange={(event) => setCustomerForm({ ...customerForm, email: event.target.value })} /></label>
            <label>Debt / Credit<input value={customerForm.debt_credit} onChange={(event) => setCustomerForm({ ...customerForm, debt_credit: Number(event.target.value) })} type="number" step="0.01" /></label>
            <button className="iconText" type="submit">Add customer</button>
          </form>
        </Panel>
        <Panel icon={User} title="Customer List" subtitle="Loyalty points update automatically after sales">
          <DataList rows={customers} empty="No customers yet" render={(customer) => <><strong>{customer.name}</strong><span>{customer.phone || 'No phone'} | {customer.loyalty_points} points | Debt/Credit {money(customer.debt_credit, currency)}</span></>} />
        </Panel>
      </div>
    );
  }

  function renderSuppliers() {
    return (
      <div className="gridTwo">
        <Panel icon={Truck} title="Supplier Management" subtitle="Supplier list, supplier products, and purchase order notes">
          <form className="dataForm" onSubmit={saveSupplier}>
            <label>Name<input value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} required /></label>
            <label>Phone<input value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} /></label>
            <label>Email<input value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} /></label>
            <label>Address<input value={supplierForm.address} onChange={(event) => setSupplierForm({ ...supplierForm, address: event.target.value })} /></label>
            <button className="iconText" type="submit">Add supplier</button>
          </form>
        </Panel>
        <Panel icon={Package} title="Supplier Products" subtitle="Products grouped by assigned supplier">
          <DataList rows={suppliers} empty="No suppliers yet" render={(supplier) => {
            const count = products.filter((product) => product.supplier_id === supplier.id).length;
            return <><strong>{supplier.name}</strong><span>{count} products | {supplier.phone || 'No phone'}</span></>;
          }} />
        </Panel>
      </div>
    );
  }

  function renderSettings() {
    return (
      <Panel icon={Settings} title="Settings" subtitle="Shop profile, tax, currency, receipt text, and permissions">
        <form className="settingsGrid" onSubmit={saveSettings}>
          <label>Shop name<input value={settings.shop_name} onChange={(event) => setSettings({ ...settings, shop_name: event.target.value })} /></label>
          <label>Currency<input value={settings.currency} onChange={(event) => setSettings({ ...settings, currency: event.target.value })} /></label>
          <label>Tax rate (%)<input value={settings.tax_rate} onChange={(event) => setSettings({ ...settings, tax_rate: event.target.value })} type="number" min="0" step="0.01" /></label>
          <label>Receipt footer<input value={settings.receipt_footer} onChange={(event) => setSettings({ ...settings, receipt_footer: event.target.value })} /></label>
          <div className="permissionsBox">
            {Object.entries(roles).map(([name, views]) => <span key={name}><Shield size={14} /> {name}: {views.length} modules</span>)}
          </div>
          <button className="iconText" type="submit">Save settings</button>
        </form>
      </Panel>
    );
  }
}

function DashboardView({ dashboard, lowStock, sales, currency, onOpenPOS }) {
  const cards = [
    ['Today sales', dashboard?.today_sales || 0],
    ['Total orders', dashboard?.total_orders || 0],
    ['Low-stock alerts', dashboard?.low_stock_count || 0],
    ['Revenue summary', dashboard?.revenue || 0],
    ['Profit report', dashboard?.profit || 0],
  ];
  return (
    <div className="dashboardView">
      <div className="heroBand">
        <div><h2>Smart POS with Scan Barcode</h2><p>Run sales, inventory, customers, suppliers, receipts, and reports from one workspace.</p></div>
        <button className="iconText" onClick={onOpenPOS}><Barcode size={18} /> Open POS</button>
      </div>
      <div className="metricGrid">
        {cards.map(([label, value]) => <div className="metricCard" key={label}><span>{label}</span><strong>{label.includes('orders') || label.includes('alerts') ? value : money(value, currency)}</strong></div>)}
      </div>
      <div className="gridTwo">
        <Panel icon={AlertTriangle} title="Low Stock" subtitle="Products that need replenishment">
          <DataList rows={lowStock.slice(0, 8)} empty="No low-stock alerts" render={(product) => <><strong>{product.name}</strong><span>Stock {product.stock}</span></>} />
        </Panel>
        <Panel icon={Receipt} title="Recent Orders" subtitle="Latest completed sales">
          <DataList rows={sales.slice(0, 8)} empty="No sales yet" render={(sale) => <><strong>Receipt #{sale.id} - {money(sale.total, currency)}</strong><span>{sale.payment_method} | {sale.created_at}</span></>} />
        </Panel>
      </div>
    </div>
  );
}

function ReportsView({ reports, currency }) {
  return (
    <div className="gridTwo">
      <Panel icon={Receipt} title="Daily Sales Report" subtitle="Orders and revenue by day">
        <DataList rows={reports?.daily_sales || []} empty="No daily sales yet" render={(row) => <><strong>{row.day}</strong><span>{row.orders} orders | {money(row.revenue, currency)}</span></>} />
      </Panel>
      <Panel icon={Package} title="Product Sales Report" subtitle="Top selling products">
        <DataList rows={reports?.product_sales || []} empty="No product sales yet" render={(row) => <><strong>{row.name}</strong><span>{row.quantity} sold | {money(row.revenue, currency)}</span></>} />
      </Panel>
      <Panel icon={FileText} title="Inventory Report" subtitle="Current inventory value and stock levels">
        <DataList rows={reports?.inventory || []} empty="No inventory yet" render={(row) => <><strong>{row.name}</strong><span>Stock {row.stock} | Price {money(row.price, currency)} | Cost {money(row.cost_price, currency)}</span></>} />
      </Panel>
      <Panel icon={Users} title="Cashier Performance" subtitle="Current demo session is tracked as Admin">
        <DataList rows={reports?.cashier_performance || []} empty="No cashier data yet" render={(row) => <><strong>{row.cashier}</strong><span>{row.orders} orders | {money(row.revenue, currency)}</span></>} />
      </Panel>
    </div>
  );
}

function Panel({ icon: Icon, title, subtitle, children, wide }) {
  return (
    <section className={`dataPanel ${wide ? 'wide' : ''}`}>
      <div className="panelHeader">
        <div className="panelTitle"><span className="panelIcon"><Icon size={18} /></span><div><h2>{title}</h2><p>{subtitle}</p></div></div>
      </div>
      {children}
    </section>
  );
}

function DataList({ rows, empty, render }) {
  if (!rows?.length) return <div className="empty"><Package size={28} /><strong>{empty}</strong></div>;
  return <div className="dataList">{rows.map((row, index) => <article key={row.id || row.name || row.day || index}>{render(row)}</article>)}</div>;
}

function ProductList({ products, suppliers, currency, onAdd, onEdit, onDelete }) {
  return (
    <div className="productList">
      {products.length === 0 ? (
        <div className="empty"><Package size={28} /><strong>No products found</strong></div>
      ) : (
        products.map((product) => {
          const supplier = suppliers.find((item) => item.id === product.supplier_id);
          return (
            <article className="productCard" key={product.id}>
              <ProductImage product={product} />
              <button className="productMain" onClick={() => onAdd(product)}>
                <strong>{product.name}</strong>
                <span>{product.sku || 'No SKU'} | {product.barcode}</span>
                <div className="productTags">
                  <span className="chip">{product.category || 'General'}</span>
                  <span className="chip">{supplier?.name || 'No supplier'}</span>
                  <span className={`chip stock ${stockTone(product.stock)}`}>{product.stock <= 0 ? 'Out of stock' : `Stock ${product.stock}`}</span>
                </div>
              </button>
              <div className="productActions">
                <strong>{money(product.price, currency)}</strong>
                <small>Cost {money(product.cost_price, currency)}</small>
                <div className="productButtons">
                  <button onClick={() => onEdit(product)}>Edit</button>
                  <button className="dangerButton" onClick={() => onDelete(product.id)} title="Delete product"><Trash2 size={16} /></button>
                </div>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}

function ReceiptActions({ sale, text, onPrint, onDownload, onShare }) {
  return (
    <div className="receiptBox">
      <div className="receiptHeader"><strong>Receipt #{sale.id}</strong><span>{sale.payment_method}</span></div>
      <pre>{text}</pre>
      <div className="receiptActions">
        <button onClick={onPrint}><Printer size={16} /> Print</button>
        <button onClick={onDownload}><Download size={16} /> Download</button>
        <button onClick={() => onShare('email')}><Mail size={16} /> Email</button>
        <button onClick={() => onShare('telegram')}><Send size={16} /> Telegram</button>
        <button onClick={() => onShare('whatsapp')}><Send size={16} /> WhatsApp</button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
