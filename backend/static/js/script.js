const API_BASE = 'http://localhost:8000';
let currentUser = null;
let notificationInterval = null;

// Переменные для сортировки и фильтрации
let currentSort = { by: 'created_at', order: 'desc' };
let currentFilters = { status: '', priority: '' };
let pendingPurchaseReqId = null;
let statusChartInstance = null;
let servicesChartInstance = null;
// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    checkAuth();
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }
});

function checkAuth() {
    const userJson = localStorage.getItem('currentUser');
    const loginScreen = document.getElementById('login-screen');
    const mainApp = document.getElementById('main-app');

    if (userJson) {
        currentUser = JSON.parse(userJson);
        loginScreen.style.display = 'none';
        mainApp.style.display = 'block';

        document.getElementById('current-user-name').textContent = currentUser.full_name || currentUser.username;

// --- ДОБАВЛЕНО: Отображение роли ---
const rolesMap = {
    'admin': 'Администратор',
    'администратор': 'Администратор',
    'technician': 'Мастер',
    'master': 'Мастер',
    'мастер': 'Мастер',
    'storekeeper': 'Кладовщик',
    'кладовщик': 'Кладовщик'
};

const roleKey = (currentUser.role || 'technician').toLowerCase().trim();
const roleDisplayElement = document.getElementById('current-user-role');
if (roleDisplayElement) {
    roleDisplayElement.textContent = rolesMap[roleKey] || currentUser.role;
}

        const role = (currentUser.role || 'technician').toLowerCase().trim();
        const isAdmin = (role === 'admin' || role === 'администратор');
        const isStorekeeper = (role === 'storekeeper' || role === 'кладовщик');
        const isMaster = !isAdmin && !isStorekeeper;

        let firstVisibleTab = null;

        document.querySelectorAll('.nav-btn').forEach(btn => {
            const tab = btn.getAttribute('data-tab');
            btn.style.display = 'none';

            if (isAdmin) {
                if (['dashboard', 'orders', 'completed-orders', 'cancelled-orders', 'clients', 'devices', 'analytics', 'services-list'].includes(tab)) {
                    btn.style.display = '';
                    if (!firstVisibleTab) firstVisibleTab = btn;
                }
            } else if (isStorekeeper) {
                if (['purchase-requests', 'parts', 'suppliers', 'completed-requests'].includes(tab)) {
                    btn.style.display = '';
                    if (!firstVisibleTab) firstVisibleTab = btn;
                }
            } else if (isMaster) {
                if (['free-orders', 'my-orders', 'devices', 'parts', 'completed-orders', 'cancelled-orders'].includes(tab)) {
                    btn.style.display = '';
                    if (!firstVisibleTab) firstVisibleTab = btn;
                }
            }
        });

        // Скрытие кнопок управления
        const btnAddDevice = document.getElementById('btn-add-device');
        if (btnAddDevice) btnAddDevice.style.display = isMaster ? 'none' : '';
        const btnAddPart = document.getElementById('btn-add-part');
        if (btnAddPart) btnAddPart.style.display = isMaster ? 'none' : '';
        const btnNewReq = document.getElementById('btn-new-request');
        if (btnNewReq) btnNewReq.style.display = isStorekeeper ? 'none' : '';

        // Инициализация событий табов
        initializeTabs();
        initializeSorting();

        // --- ИСПРАВЛЕНИЕ: ПРИНУДИТЕЛЬНАЯ ЗАГРУЗКА ДАННЫХ ПРИ ВХОДЕ ---
        if (firstVisibleTab) {
            const tabId = firstVisibleTab.getAttribute('data-tab');

            // Активируем вкладку визуально
            document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
            firstVisibleTab.classList.add('active');
            const tabElement = document.getElementById(tabId);
            if (tabElement) tabElement.classList.add('active');

            // Вызываем загрузку данных вручную в зависимости от того, какой таб открылся первым
            if (tabId === 'dashboard') loadDashboard();
            else if (tabId === 'orders') loadOrders();
            else if (tabId === 'free-orders') loadFreeOrders();
            else if (tabId === 'purchase-requests') loadPurchaseRequests();
            else if (tabId === 'parts') loadParts();
            else if (tabId === 'clients') loadClients();
        }
        // -----------------------------------------------------------

        setTimeout(checkNotifications, 2000);
        if (notificationInterval) clearInterval(notificationInterval);
        notificationInterval = setInterval(checkNotifications, 15000);

    } else {
        currentUser = null;
        loginScreen.style.display = 'flex';
        mainApp.style.display = 'none';
        if (notificationInterval) clearInterval(notificationInterval);
    }
}

async function handleLogin(event) {
    event.preventDefault();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;
    const errorDiv = document.getElementById('login-error');

    try {
        const response = await fetch(`${API_BASE}/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password })
        });

        if (response.ok) {
            const data = await response.json();
            if (data && data.user) {
                localStorage.setItem('currentUser', JSON.stringify(data.user));
                errorDiv.style.display = 'none';
                checkAuth();
            } else {
                errorDiv.textContent = 'Не удалось получить данные пользователя';
                errorDiv.style.display = 'block';
            }
        } else {
            const errorData = await response.json();
            errorDiv.textContent = errorData.detail || 'Ошибка авторизации';
            errorDiv.style.display = 'block';
        }
    } catch (error) {
        errorDiv.textContent = 'Ошибка подключения к серверу';
        errorDiv.style.display = 'block';
    }
}

function logout() {
    localStorage.removeItem('currentUser');
    currentUser = null;
    if (notificationInterval) clearInterval(notificationInterval);
    document.getElementById('login-form').reset();
    checkAuth();
}

// Управление табами
function initializeTabs() {
    document.querySelectorAll('.nav-btn').forEach(button => {
        // Убираем старые обработчики во избежание дублей
        const newBtn = button.cloneNode(true);
        button.parentNode.replaceChild(newBtn, button);

        newBtn.addEventListener('click', function() {
            document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));

            this.classList.add('active');
            const tabId = this.getAttribute('data-tab');
            const tabElement = document.getElementById(tabId);
            if (tabElement) tabElement.classList.add('active');

            if (tabId === 'orders') loadOrders();
            else if (tabId === 'completed-orders') loadCompletedOrders();
            else if (tabId === 'cancelled-orders') loadCancelledOrders();
            else if (tabId === 'clients') loadClients();
            else if (tabId === 'devices') loadDevices();
            else if (tabId === 'dashboard') loadDashboard();
            else if (tabId === 'parts') loadParts();
            else if (tabId === 'purchase-requests') loadPurchaseRequests();
            else if (tabId === 'completed-requests') loadCompletedRequests();
            else if (tabId === 'free-orders') loadFreeOrders();
            else if (tabId === 'my-orders') loadMyOrders();
            else if (tabId === 'analytics') loadAnalytics();
            else if (tabId === 'services-list') loadServices();
            else if (tabId === 'suppliers') {
                loadSuppliers();
            }
        });
    });
}

// Модальное окно
const modal = document.getElementById('modal');
const closeBtn = document.querySelector('.close');

if (closeBtn) {
    closeBtn.onclick = closeModal;
}

window.onclick = (event) => {
    if (event.target === modal) {
        closeModal();
    }
}

function openModal() {
    modal.style.display = 'block';
    document.body.classList.add('modal-open');
}

function closeModal() {
    modal.style.display = 'none';
    document.body.classList.remove('modal-open');
}

async function fetchData(endpoint) {
    const response = await fetch(`${API_BASE}${endpoint}`);
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }
    return response.json();
}

// Загрузка дашборда
async function loadDashboard() {
    try {
        const stats = await fetchData('/stats/dashboard');

        if (document.getElementById('total-orders')) {
            document.getElementById('total-orders').textContent = stats.total_orders || 0;
        }
        if (document.getElementById('in-progress')) {
            document.getElementById('in-progress').textContent = stats.in_progress || 0;
        }
        if (document.getElementById('completed')) {
            document.getElementById('completed').textContent = stats.completed || 0;
        }
        if (document.getElementById('new-orders')) {
            document.getElementById('new-orders').textContent = stats.new_orders || 0;
        }

        const orders = await fetchData('/repair-orders/?sort_by=created_at&sort_order=desc&limit=5');
        const recentOrders = orders.slice(0, 5);

        const ordersList = document.getElementById('recent-orders-list');
        if (ordersList) {
            if (recentOrders.length === 0) {
                ordersList.innerHTML = '<p>Нет заказов</p>';
                return;
            }

            ordersList.innerHTML = recentOrders.map(order => `
                <div class="order-card status-${order.status}">
                    <div class="order-header">
                        <h4>Заказ #${order.order_number}</h4>
                        <span class="status-badge status-${order.status}">${getStatusText(order.status)}</span>
                    </div>
                    <p><strong>Приоритет:</strong> ${getPriorityText(order.priority)}</p>
                    <p><strong>Дата:</strong> ${new Date(order.created_at).toLocaleDateString()}</p>
                    <div class="order-actions">
                        <button class="btn-primary" onclick="editOrder(${order.id})">Редактировать</button>
                        <button class="btn-secondary" onclick="exportDocument('acceptance_act', ${order.id}, 'docx')">Акт DOCX</button>
                        <button class="btn-secondary" onclick="exportDocument('acceptance_act', ${order.id}, 'pdf')">Акт PDF</button>
                    </div>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Error loading dashboard:', error);
        showError('Ошибка загрузки дашборда');
    }
}

// Загрузка заказов (Для Админа)
async function loadOrders() {
     try {
        const params = new URLSearchParams({
            sort_by: currentSort.by,
            sort_order: currentSort.order,
            exclude_status: 'completed',
            exclude_status: 'completed,cancelled',
            ...(currentFilters.status && { status: currentFilters.status }),
            ...(currentFilters.priority && { priority: currentFilters.priority })
        });

        const orders = await fetchData(`/repair-orders/?${params}`);
        displayOrders(orders);
        updateSortIndicators();

    } catch (error) {
        console.error('Error loading orders:', error);
        const ordersList = document.getElementById('orders-list');
        if (ordersList) {
            ordersList.innerHTML = '<p class="error">Ошибка загрузки заказов. Проверьте подключение к серверу.</p>';
        }
    }
}

function displayOrders(orders) {
    const ordersList = document.getElementById('orders-list');
    if (ordersList) {
        if (orders.length === 0) {
            ordersList.innerHTML = `<div class="no-orders"><p>Нет заказов</p></div>`;
            return;
        }

        ordersList.innerHTML = orders.map(order => `
            <div class="order-card status-${order.status}">
                <div class="order-header">
                    <div>
                        <h4>Заказ #${order.order_number}</h4>
                        <span class="order-date">${new Date(order.created_at).toLocaleDateString()}</span>
                    </div>
                    <span class="status-badge status-${order.status}">${getStatusText(order.status)}</span>
                </div>
                <div class="order-details">
                    <p><strong>Диагностика:</strong> ${order.diagnosis || 'Не указана'}</p>
                    <p><strong>Стоимость:</strong> ${order.estimated_cost ? order.estimated_cost + ' руб.' : 'Не оценена'}</p>
                </div>
                <div class="order-actions">
                    <button class="btn-primary" onclick="editOrder(${order.id})">Редактировать</button>
                    <button class="btn-secondary" onclick="viewOrderFullDetails(${order.id})">Подробнее</button>
                    <button class="btn-secondary" onclick="exportDocument('acceptance_act', ${order.id}, 'docx')">Акт DOCX</button>
                    <button class="btn-secondary" onclick="exportDocument('acceptance_act', ${order.id}, 'pdf')">Акт PDF</button>
                </div>
            </div>
        `).join('');
    }
}

// Завершенные заказы
async function loadCompletedOrders() {
    try {
        const orders = await fetchData(`/repair-orders/?status=completed&sort_by=updated_at&sort_order=desc`);
        displayCompletedOrders(orders);
    } catch (error) {
        console.error('Error loading completed orders:', error);
        const list = document.getElementById('completed-orders-list');
        if (list) list.innerHTML = '<p class="error">Ошибка загрузки архива заказов</p>';
    }
}

function displayCompletedOrders(orders) {
    const list = document.getElementById('completed-orders-list');
    if (!list) return;

    if (orders.length === 0) {
        list.innerHTML = `<div class="no-orders"><p>Нет завершенных заказов</p></div>`;
        return;
    }

    list.innerHTML = orders.map(order => `
        <div class="order-card status-completed" style="opacity: 0.8;">
            <div class="order-header">
                <div>
                    <h4>Заказ #${order.order_number}</h4>
                    <span class="order-date">Создан: ${new Date(order.created_at).toLocaleDateString()}</span>
                </div>
                <span class="status-badge status-completed">Завершен</span>
            </div>
            <div class="order-details">
                <p><strong>Финальная стоимость:</strong> ${order.final_cost ? order.final_cost + ' руб.' : (order.estimated_cost ? order.estimated_cost + ' руб.' : 'Не указана')}</p>
                <p><strong>Дата завершения:</strong> ${new Date(order.updated_at).toLocaleDateString()}</p>
            </div>
            <div class="order-actions">
                <button class="btn-primary" onclick="returnToWork(${order.id})">Вернуть в работу</button>
                <button class="btn-secondary" onclick="viewOrderFullDetails(${order.id})">Полные данные</button>
            </div>
        </div>
    `).join('');
}

async function returnToWork(orderId) {
    if (!confirm('Вернуть этот заказ обратно в список активных (В работе)?')) {
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                status: 'in_progress',
                modifier_name: currentUser ? (currentUser.full_name || currentUser.username) : "Мастер"
            })
        });

        if (response.ok) {
            loadCompletedOrders();
            loadCancelledOrders();
            loadOrders();
            loadDashboard();
            loadDevices();
            alert('Заказ успешно возвращен в работу!');
        } else {
            throw new Error('Ошибка обновления статуса');
        }
    } catch (error) {
        console.error('Error returning order to work:', error);
        alert('Ошибка при возвращении заказа в работу');
    }
}

async function loadCancelledOrders() {
    try {
        const orders = await fetchData(`/repair-orders/?status=cancelled&sort_by=updated_at&sort_order=desc`);
        displayCancelledOrders(orders);
    } catch (error) {
        console.error('Error loading cancelled orders:', error);
        const list = document.getElementById('cancelled-orders-list');
        if (list) list.innerHTML = '<p class="error">Ошибка загрузки отмененных заказов</p>';
    }
}

function displayCancelledOrders(orders) {
    const list = document.getElementById('cancelled-orders-list');
    if (!list) return;

    if (orders.length === 0) {
        list.innerHTML = `<div class="no-orders"><p>Нет отмененных заказов</p></div>`;
        return;
    }

    list.innerHTML = orders.map(order => `
        <div class="order-card status-cancelled" style="opacity: 0.8; background: #fff5f5;">
            <div class="order-header">
                <div>
                    <h4>Заказ #${order.order_number}</h4>
                    <span class="order-date">Создан: ${new Date(order.created_at).toLocaleDateString()}</span>
                </div>
                <span class="status-badge status-cancelled">Отменен</span>
            </div>
            <div class="order-details">
                <p><strong>Причина / Диагностика:</strong> ${order.diagnosis || 'Не указана'}</p>
                <p><strong>Дата отмены:</strong> ${new Date(order.updated_at).toLocaleDateString()}</p>
            </div>
            <div class="order-actions">
                <button class="btn-primary" onclick="returnToWork(${order.id})">Вернуть в работу</button>
                <button class="btn-secondary" onclick="viewOrderFullDetails(${order.id})">Полные данные</button>
            </div>
        </div>
    `).join('');
}

async function loadClients() {
    try {
        const clients = await fetchData('/clients/');
        const clientsList = document.getElementById('clients-list');
        if (clientsList) {
            clientsList.innerHTML = clients.map(client => `
                <div class="client-card">
                    <div class="card-header">
                        <h4>${client.full_name}</h4>
                        <div class="header-buttons">
                            <button class="btn-secondary" onclick="viewClientDetails(${client.id})">Подробнее</button>
                            <button class="btn-primary" onclick="editClient(${client.id})">Изменить</button>
                        </div>
                    </div>
                    <p><strong>Телефон:</strong> ${client.phone}</p>
                    <p><strong>Компания:</strong> ${client.company_name || '—'}</p>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Error loading clients:', error);
    }
}

async function loadDevices() {
    try {
        const devices = await fetchData('/devices/?hide_completed=true');
        const devicesList = document.getElementById('devices-list');

        if (devicesList) {
            const role = (currentUser.role || 'technician').toLowerCase().trim();
            const isAdmin = (role === 'admin' || role === 'администратор');
            const isMaster = !isAdmin && !((role === 'storekeeper' || role === 'кладовщик'));

            devicesList.innerHTML = devices.map(device => {
                const editButtonHTML = !isMaster ? `<button class="btn-primary" onclick="editDevice(${device.id})">Изменить</button>` : '';

                // Используем картинку-заглушку, если фото нет
                const imagePath = device.image_url
                    ? `${API_BASE}${device.image_url}`
                    : 'https://via.placeholder.com/300x200?text=Нет+фото';

                // Создаем обертку для картинки
                const imageHTML = `
                    <div class="device-img-wrapper">
                        <img src="${imagePath}" alt="${device.brand}" class="device-card-image">
                    </div>
                `;

                return `
                <div class="device-card">
                    ${imageHTML}
                    <div class="card-content" style="padding: 15px;">
                        <div class="card-header">
                            <h4>${device.brand} ${device.model}</h4>
                            <div class="header-buttons">
                                <button class="btn-secondary" onclick="viewDeviceDetails(${device.id})">Подробнее</button>
                                ${editButtonHTML}
                            </div>
                        </div>
                        <p><strong>Тип:</strong> ${device.device_type}</p>
                        <p><strong>Серийный номер:</strong> ${device.serial_number || '—'}</p>
                    </div>
                </div>
                `;
            }).join('');
        }
    } catch (error) {
        console.error('Error loading devices:', error);
    }
}

// Сортировка и Фильтрация
async function initializeSorting() {
    try {
        const options = await fetchData('/repair-orders/options');

        const statusFilter = document.getElementById('status-filter');
        if (statusFilter) {
            // Список статусов, которые мы ХОТИМ видеть в фильтре
            const targetStatuses = ['new', 'in_progress'];

            // Фильтруем статусы, полученные от сервера, оставляя только нужные
            const filteredStatuses = options.statuses.filter(s => targetStatuses.includes(s));

            // Генерируем HTML. Если вдруг в базе еще нет заказов со статусом 'new',
            // но мы хотим его видеть, можно добавить его вручную.
            statusFilter.innerHTML = `
                <option value="">Все активные</option>
                ${filteredStatuses.map(status => `
                    <option value="${status}">${getStatusText(status)}</option>
                `).join('')}
            `;

            // Если массив filteredStatuses оказался пуст (в базе нет таких заказов),
            // принудительно добавляем "Новый", чтобы фильтр не был пустым
            if (filteredStatuses.length === 0) {
                statusFilter.innerHTML = `
                    <option value="">Все активные</option>
                    <option value="new">Новый</option>
                    <option value="in_progress">В работе</option>
                `;
            }
        }

        const priorityFilter = document.getElementById('priority-filter');
        if (priorityFilter) {
            priorityFilter.innerHTML = `<option value="">Все приоритеты</option>${options.priorities.map(priority => `<option value="${priority}">${getPriorityText(priority)}</option>`).join('')}`;
        }
    } catch (error) {
        console.error("Ошибка при инициализации фильтров:", error);
    }
}

function applySort(sortBy) {
    currentSort.order = currentSort.by === sortBy && currentSort.order === 'asc' ? 'desc' : 'asc';
    currentSort.by = sortBy;
    loadOrders();
}

function applyFilter(filterType, value) {
    currentFilters[filterType] = value;
    loadOrders();
}

function clearFilters() {
    currentFilters = { status: '', priority: '' };
    const statusFilter = document.getElementById('status-filter');
    if (statusFilter) statusFilter.value = '';
    const priorityFilter = document.getElementById('priority-filter');
    if (priorityFilter) priorityFilter.value = '';
    loadOrders();
}

function updateSortIndicators() {
    document.querySelectorAll('.sort-btn').forEach(btn => btn.classList.remove('sort-asc', 'sort-desc'));
    const activeButton = document.querySelector(`[data-sort="${currentSort.by}"]`);
    if (activeButton) {
        activeButton.classList.add(`sort-${currentSort.order}`);
    }
}

function searchOrders() {
    const searchTerm = document.getElementById('search-orders').value.toLowerCase();
    document.querySelectorAll('#orders-list .order-card').forEach(card => {
        const text = card.textContent.toLowerCase();
        card.style.display = text.includes(searchTerm) ? 'block' : 'none';
    });
}

// Экспорт
async function exportDocument(documentType, orderId = null, format) {
    try {
        const response = await fetch(`${API_BASE}/export/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ document_type: documentType, order_id: orderId, format: format })
        });
        if (response.ok) {
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
            a.download = `${documentType}_${orderId || ''}_${timestamp}.${format}`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } else {
            const errorText = await response.text();
            throw new Error(`Ошибка при экспорте: ${errorText}`);
        }
    } catch (error) {
        console.error('Ошибка экспорта:', error);
        alert(`Ошибка при экспорте документа: ${error.message}`);
    }
}

function getStatusText(status) {
    const statuses = { 'new': 'Новый', 'in_progress': 'В работе', 'completed': 'Завершен', 'cancelled': 'Отменен' };
    return statuses[status] || status;
}

function getPriorityText(priority) {
    const priorities = { 'low': 'Низкий', 'medium': 'Средний', 'high': 'Высокий'};
    return priorities[priority] || priority;
}

function showError(message) {
    console.error('Error:', message);
    alert(message);
}

// Модалки Создания (Заказы, Клиенты, Устройства)
async function showAddOrderModal() {
    openModal();
    const modalBody = document.getElementById('modal-body');
    modalBody.innerHTML = `<h3>Загрузка...</h3>`;

    try {
        const devices = await fetchData('/devices/');
        const services = await fetchData('/services/');

        modalBody.innerHTML = `
            <h3>Новый заказ на ремонт</h3>
            <form id="add-order-form">
                <div class="form-group"><label>Устройство:</label>
                    <select id="device-id" required>
                        <option value="">Выберите устройство</option>
                        ${devices.map(d => `<option value="${d.id}">${d.brand} ${d.model}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group"><label>Вид услуги (по прайсу):</label>
                    <!-- Добавлен onchange -->
                    <select id="service-id" required onchange="document.getElementById('custom-price').value = this.options[this.selectedIndex].getAttribute('data-price')">
                        <option value="" data-price="">Выберите услугу</option>
                        ${services.map(s => `<option value="${s.id}" data-price="${s.price}">${s.name} (${s.price} руб.)</option>`).join('')}
                    </select>
                </div>
                <!-- НОВОЕ ПОЛЕ: СТОИМОСТЬ -->
                <div class="form-group"><label>Стоимость ремонта (руб):</label>
                    <input type="number" step="0.01" id="custom-price" required placeholder="Заполнится автоматически">
                    <small style="color: var(--text-secondary);">Можно изменить вручную при нестандартном ремонте</small>
                </div>
                <div class="form-group"><label>Диагностика:</label><textarea id="diagnosis" rows="3"></textarea></div>
                <div class="form-group"><label>Приоритет:</label>
                    <select id="priority"><option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Высокий</option></select>
                </div>
                <div class="form-actions"><button type="submit" class="btn-primary">Создать заказ</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
            </form>`;

        document.getElementById('add-order-form').addEventListener('submit', createOrder);
    } catch (e) {
        modalBody.innerHTML = `<p class="error">Ошибка загрузки справочников</p>`;
    }
}

function showAddClientModal() {
    const modalBody = document.getElementById('modal-body');
    if (modalBody) {
        modalBody.innerHTML = `
            <h3>Новый клиент</h3>
            <form id="add-client-form">
                <div class="form-group"><label for="full-name">ФИО:</label><input type="text" id="full-name" required></div>
                <div class="form-group"><label for="phone">Телефон:</label><input type="tel" id="phone" required></div>
                <div class="form-group"><label for="email">Email:</label><input type="email" id="email"></div>
                <div class="form-group"><label for="company-name">Компания:</label><input type="text" id="company-name"></div>
                <div class="form-group"><label for="address">Адрес:</label><textarea id="address" rows="2"></textarea></div>
                <div class="form-actions"><button type="submit" class="btn-primary">Добавить клиента</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
            </form>`;
        document.getElementById('add-client-form').addEventListener('submit', createClient);
    }
    openModal();
}

function showAddDeviceModal() {
    const modalBody = document.getElementById('modal-body');
    if (modalBody) {
        modalBody.innerHTML = `
            <h3>Новое устройство</h3>
            <form id="add-device-form">
                <div class="form-group"><label for="device-client">Клиент:</label><select id="device-client" required><option value="">Загрузка...</option></select></div>
                <div class="form-group"><label for="device-type">Тип устройства:</label><select id="device-type" required><option value="">Выберите тип</option><option value="phone">Телефон</option><option value="laptop">Ноутбук</option><option value="tablet">Планшет</option><option value="computer">Компьютер</option><option value="other">Другое</option></select></div>
                <div class="form-group"><label for="device-brand">Бренд:</label><input type="text" id="device-brand" required></div>
                <div class="form-group"><label for="device-model">Модель:</label><input type="text" id="device-model" required></div>
                <div class="form-group"><label for="device-serial">Серийный номер:</label><input type="text" id="device-serial"></div>
                <div class="form-group"><label for="device-problem">Описание проблемы:</label><textarea id="device-problem" rows="3" required></textarea></div>
                <div class="form-group"><label for="device-accessories">Комплектация:</label><textarea id="device-accessories" rows="2" placeholder="Зарядное устройство, кабель, чехол..."></textarea></div>

                <!-- V-- ДОБАВЬТЕ ЭТОТ БЛОК --V -->
                <div class="form-group">
                    <label for="device-image">Фотография устройства:</label>
                    <input type="file" id="device-image" accept="image/*">
                </div>
                <!-- ^-- КОНЕЦ БЛОКА --^ -->

                <div class="form-actions"><button type="submit" class="btn-primary">Добавить устройство</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
            </form>`;
        loadClientsForDeviceSelect();
        document.getElementById('add-device-form').addEventListener('submit', createDevice);
    }
    openModal();
}

async function loadDevicesForOrderSelect() {
    try {
        const devices = await fetchData('/devices/');
        const select = document.getElementById('device-id');
        select.innerHTML = '<option value="">Выберите устройство</option>';
        devices.forEach(device => {
            const option = document.createElement('option');
            option.value = device.id;
            option.textContent = `${device.brand} ${device.model} (${device.device_type})`;
            select.appendChild(option);
        });
    } catch (error) { console.error('Error:', error); }
}

async function loadClientsForDeviceSelect() {
    try {
        const clients = await fetchData('/clients/');
        const select = document.getElementById('device-client');
        select.innerHTML = '<option value="">Выберите клиента</option>';
        clients.forEach(client => {
            const option = document.createElement('option');
            option.value = client.id;
            option.textContent = `${client.full_name} (${client.phone})`;
            select.appendChild(option);
        });
    } catch (error) { console.error('Error:', error); }
}

async function createOrder(event) {
    event.preventDefault();
    try {
        const formData = {
            device_id: parseInt(document.getElementById('device-id').value),
            service_id: parseInt(document.getElementById('service-id').value),
            technician_id: 1,
            diagnosis: document.getElementById('diagnosis').value || null,
            priority: document.getElementById('priority').value,
            custom_price: parseFloat(document.getElementById('custom-price').value) // ОТПРАВЛЯЕМ КАСТОМНУЮ ЦЕНУ
        };
        const response = await fetch(`${API_BASE}/repair-orders/`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formData)
        });
        if (response.ok) {
            closeModal(); loadOrders(); loadDashboard(); loadDevices();
            alert('Заказ успешно создан!');
        } else { throw new Error('Ошибка'); }
    } catch (error) { alert('Ошибка при создании заказа'); }
}

async function createClient(event) {
    event.preventDefault();
    try {
        const formData = {
            full_name: document.getElementById('full-name').value,
            phone: document.getElementById('phone').value,
            email: document.getElementById('email').value || null,
            company_name: document.getElementById('company-name').value || null,
            address: document.getElementById('address').value || null
        };
        const response = await fetch(`${API_BASE}/clients/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        });
        if (response.ok) {
            closeModal();
            loadClients();
            alert('Клиент успешно добавлен!');
        } else { throw new Error('Ошибка добавления клиента'); }
    } catch (error) { alert('Ошибка при добавлении клиента'); }
}

 async function createDevice(event) {
    event.preventDefault();

    // Используем FormData для отправки файлов
    const formData = new FormData();
    formData.append('client_id', document.getElementById('device-client').value);
    formData.append('device_type', document.getElementById('device-type').value);
    formData.append('brand', document.getElementById('device-brand').value);
    formData.append('model', document.getElementById('device-model').value);
    formData.append('serial_number', document.getElementById('device-serial').value || '');
    formData.append('problem_description', document.getElementById('device-problem').value);
    formData.append('accessories', document.getElementById('device-accessories').value || '');

    // Добавляем файл, если он выбран
    const imageInput = document.getElementById('device-image');
    if (imageInput.files[0]) {
        formData.append('file', imageInput.files[0]);
    }

    try {
        const response = await fetch(`${API_BASE}/devices/`, {
            method: 'POST',
            // ВАЖНО: Не указываем 'Content-Type', браузер сделает это сам для FormData
            body: formData
        });
        if (response.ok) {
            closeModal();
            loadDevices();
            alert('Устройство успешно добавлено!');
        } else {
            const error = await response.json();
            throw new Error(error.detail || 'Ошибка добавления устройства');
        }
    } catch (error) {
        alert(`Ошибка при добавлении устройства: ${error.message}`);
    }
}

async function editOrder(orderId) {
    try {
        // --- НАЧАЛО ИЗМЕНЕНИЙ ---
        // 1. Определяем роль текущего пользователя
        const role = (currentUser.role || 'technician').toLowerCase().trim();
        const isAdmin = (role === 'admin' || role === 'администратор');
        const isMaster = !isAdmin; // Все, кто не админ - мастер (для этой логики)

        // 2. Готовим атрибуты disabled для полей
        const statusDisabledAttr = isAdmin ? 'disabled' : ''; // Админ НЕ может менять статус
        const priorityDisabledAttr = isMaster ? 'disabled' : ''; // Мастер НЕ может менять приоритет
        // --- КОНЕЦ ИЗМЕНЕНИЙ ---

        const orderData = await fetchData(`/repair-orders/${orderId}/full`);
        const { order, device, client } = orderData;
        const attachedParts = await fetchData(`/repair-orders/${orderId}/parts`);

        let partsHtml = '';
        if (attachedParts.length > 0) {
            partsHtml = `<div style="margin-top: 1rem; margin-bottom: 1rem;"><h4>Установленные запчасти:</h4><ul style="list-style: none; padding: 0;">`;
            attachedParts.forEach(p => {
                partsHtml += `
                    <li style="display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; padding: 0.5rem; margin-bottom: 0.25rem; border-radius: 4px;">
                        <span>${p.part_name} (${p.quantity} шт.)</span>
                        <button type="button" class="btn-danger" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;" onclick="removePartFromOrder(${orderId}, ${p.id})">Вернуть</button>
                    </li>`;
            });
            partsHtml += `</ul></div><hr style="margin-bottom: 1rem;">`;
        }

        const modalBody = document.getElementById('modal-body');
        if (modalBody) {
            modalBody.innerHTML = `
                <h3>Редактирование заказа #${order.order_number}</h3>
                <div class="order-info"><p><strong>Клиент:</strong> ${client?.full_name || 'Не указан'}</p><p><strong>Устройство:</strong> ${device?.brand || ''} ${device?.model || ''}</p></div>
                ${partsHtml}
                <form id="edit-order-form">

                    <!-- V-- ИЗМЕНЕНО ЗДЕСЬ --V -->
                    <div class="form-group">
                        <label for="edit-status">Статус:</label>
                        <select id="edit-status" ${statusDisabledAttr}>
                            <option value="new" ${order.status === 'new' ? 'selected' : ''}>Новый</option>
                            <option value="in_progress" ${order.status === 'in_progress' ? 'selected' : ''}>В работе</option>
                            <option value="completed" ${order.status === 'completed' ? 'selected' : ''}>Завершен</option>
                            <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>Отменен</option>
                        </select>
                    </div>

                    <!-- V-- ВОССТАНОВЛЕНО И ИЗМЕНЕНО ЗДЕСЬ --V -->
                    <div class="form-group">
                        <label for="edit-priority">Приоритет:</label>
                        <select id="edit-priority" ${priorityDisabledAttr}>
                            <option value="low" ${order.priority === 'low' ? 'selected' : ''}>Низкий</option>
                            <option value="medium" ${order.priority === 'medium' ? 'selected' : ''}>Средний</option>
                            <option value="high" ${order.priority === 'high' ? 'selected' : ''}>Высокий</option>
                            <option value="urgent" ${order.priority === 'urgent' ? 'selected' : ''}>Срочный</option>
                        </select>
                    </div>
                    <!-- ^-- КОНЕЦ ИЗМЕНЕНИЙ --^ -->

                    <div class="form-group"><label for="edit-diagnosis">Диагностика:</label><textarea id="edit-diagnosis" rows="3">${order.diagnosis || ''}</textarea></div>
                    <div class="form-group"><label for="edit-repair-description">Описание ремонта:</label><textarea id="edit-repair-description" rows="3">${order.repair_description || ''}</textarea></div>
                    <div class="form-group"><label for="edit-estimated-cost">Стоимость ремонта (руб):</label><input type="number" id="edit-estimated-cost" step="0.01" value="${order.estimated_cost || ''}"></div>
                    <div class="form-actions"><button type="submit" class="btn-primary">Сохранить</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
                </form>`;
            document.getElementById('edit-order-form').addEventListener('submit', (e) => saveOrderChanges(e, orderId));
        }
        openModal();
    } catch (error) { alert('Ошибка загрузки данных заказа'); }
}

async function saveOrderChanges(event, orderId) {
    event.preventDefault();
    try {
        const role = (currentUser.role || 'technician').toLowerCase().trim();
        const isAdmin = (role === 'admin' || role === 'администратор');
        const isMaster = !isAdmin;

        // Собираем базовые данные, которые могут менять все
        const formData = {
            diagnosis: document.getElementById('edit-diagnosis').value || null,
            repair_description: document.getElementById('edit-repair-description').value || null,
            estimated_cost: document.getElementById('edit-estimated-cost').value ? parseFloat(document.getElementById('edit-estimated-cost').value) : null,
            modifier_name: currentUser ? (currentUser.full_name || currentUser.username) : "Мастер"
        };

        // Добавляем поля в зависимости от роли
        if (!isAdmin) { // Мастер может менять статус
            formData.status = document.getElementById('edit-status').value;
        }
        if (!isMaster) { // Админ может менять приоритет
            formData.priority = document.getElementById('edit-priority').value;
        }

        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        });

        if (response.ok) {
            closeModal();
            loadOrders();
            const newStatus = formData.status || document.getElementById('edit-status').value;
            if (newStatus === 'completed') loadCompletedOrders();
            if (newStatus === 'cancelled') loadCancelledOrders();
            loadDashboard();
            loadDevices();
            loadMyOrders();
            loadFreeOrders();
            alert('Изменения сохранены успешно!');
        } else {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'Ошибка сохранения');
        }
    } catch (error) { alert(`Ошибка при сохранении изменений: ${error.message}`); }
}

async function viewOrderFullDetails(orderId) {
    try {
        const orderData = await fetchData(`/repair-orders/${orderId}/full`);
        const { order, device, client } = orderData;

        const modalBody = document.getElementById('modal-body');
        if (modalBody) {
            modalBody.innerHTML = `
                <div class="details-view">
                    <h3>Детальная информация о заказе #${order.order_number}</h3>
                    <div class="info-section">
                        <p><strong>Статус:</strong> ${getStatusText(order.status)}</p>
                        <p><strong>Приоритет:</strong> ${getPriorityText(order.priority)}</p>
                        <p><strong>Дата создания:</strong> ${new Date(order.created_at).toLocaleString()}</p>
                        <p><strong>Последнее обновление:</strong> ${new Date(order.updated_at).toLocaleString()}</p>
                        ${order.estimated_completion_date ? `<p><strong>Плановая дата завершения:</strong> ${new Date(order.estimated_completion_date).toLocaleDateString()}</p>` : ''}
                    </div>
                    <hr>
                    <h4>Клиент</h4>
                    <div class="info-section">
                        <p><strong>ФИО:</strong> ${client?.full_name || 'Не указан'}</p>
                        <p><strong>Телефон:</strong> ${client?.phone || 'Не указан'}</p>
                        <p><strong>Email:</strong> ${client?.email || 'Не указан'}</p>
                        <p><strong>Компания:</strong> ${client?.company_name || '—'}</p>
                    </div>
                    <hr>
                    <h4>Устройство</h4>
                    <div class="info-section">
                        <p><strong>Тип:</strong> ${device?.device_type || 'Не указан'}</p>
                        <p><strong>Бренд:</strong> ${device?.brand || '—'}</p>
                        <p><strong>Модель:</strong> ${device?.model || '—'}</p>
                        <p><strong>Серийный номер:</strong> ${device?.serial_number || '—'}</p>
                        <p><strong>Описание проблемы:</strong> ${device?.problem_description || 'Не указано'}</p>
                        <p><strong>Комплектация:</strong> ${device?.accessories || 'Не указана'}</p>
                    </div>
                    <hr>
                    <h4>Ремонт</h4>
                    <div class="info-section">
                        <p><strong>Диагностика:</strong> ${order.diagnosis || 'Не указана'}</p>
                        <p><strong>Описание ремонта:</strong> ${order.repair_description || 'Не указано'}</p>
                        <p><strong>Примерная стоимость:</strong> ${order.estimated_cost ? order.estimated_cost + ' руб.' : 'Не указана'}</p>
                        <p><strong>Финальная стоимость:</strong> ${order.final_cost ? order.final_cost + ' руб.' : 'Не указана'}</p>
                        ${order.completed_at ? `<p><strong>Дата фактического завершения:</strong> ${new Date(order.completed_at).toLocaleString()}</p>` : ''}
                    </div>
                    <div class="form-actions">
                        <button class="btn-primary" onclick="editOrder(${order.id})">Редактировать</button>
                        <button class="btn-secondary" onclick="closeModal()">Закрыть</button>
                    </div>
                </div>
            `;
        }
        openModal();
    } catch (error) { alert('Ошибка загрузки данных заказа'); }
}

async function deleteOrder(orderId, orderNumber) {
    if (!confirm(`Вы уверены, что хотите удалить заказ #${orderNumber}?`)) return;
    try {
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, { method: 'DELETE' });
        if (response.ok) {
            loadOrders();
            loadDashboard();
            loadDevices();
            alert('Заказ успешно удален!');
        } else { throw new Error('Ошибка удаления заказа'); }
    } catch (error) { alert('Ошибка при удалении заказа'); }
}

async function editClient(clientId) {
    try {
        const client = await fetchData(`/clients/${clientId}`);
        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <h3>Редактировать клиента</h3>
            <form id="edit-client-form">
                <div class="form-group"><label>ФИО:</label><input type="text" id="edit-full-name" value="${client.full_name}" required></div>
                <div class="form-group"><label>Телефон:</label><input type="tel" id="edit-phone" value="${client.phone}" required></div>
                <div class="form-group"><label>Email:</label><input type="email" id="edit-email" value="${client.email || ''}"></div>
                <div class="form-group"><label>Компания:</label><input type="text" id="edit-company" value="${client.company_name || ''}"></div>
                <div class="form-group"><label>Адрес:</label><textarea id="edit-address">${client.address || ''}</textarea></div>
                <div class="form-actions">
                    <button type="submit" class="btn-primary">Сохранить</button>
                    <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
                </div>
            </form>`;
        document.getElementById('edit-client-form').addEventListener('submit', (e) => saveClientChanges(e, clientId));
        openModal();
    } catch (error) { alert('Ошибка загрузки данных клиента'); }
}

async function saveClientChanges(event, clientId) {
    event.preventDefault();
    const data = {
        full_name: document.getElementById('edit-full-name').value,
        phone: document.getElementById('edit-phone').value,
        email: document.getElementById('edit-email').value || null,
        company_name: document.getElementById('edit-company').value || null,
        address: document.getElementById('edit-address').value || null
    };
    const response = await fetch(`${API_BASE}/clients/${clientId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });
    if (response.ok) { closeModal(); loadClients(); }
}

async function deleteClient(clientId, clientName) {
    if (!confirm(`Вы уверены, что хотите удалить клиента "${clientName}"?`)) return;
    try {
        const response = await fetch(`${API_BASE}/clients/${clientId}`, { method: 'DELETE' });
        if (response.ok) {
            loadClients();
            alert('Клиент успешно удален!');
        } else { throw new Error('Ошибка удаления клиента'); }
    } catch (error) { alert('Ошибка при удалении клиента'); }
}

async function editDevice(deviceId) {
    try {
        const device = await fetchData(`/devices/${deviceId}`);
        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <h3>Редактировать устройство</h3>
            <form id="edit-device-form">
                <div class="form-group"><label>Тип:</label><input type="text" id="edit-dev-type" value="${device.device_type}" required></div>
                <div class="form-group"><label>Бренд:</label><input type="text" id="edit-dev-brand" value="${device.brand}" required></div>
                <div class="form-group"><label>Модель:</label><input type="text" id="edit-dev-model" value="${device.model}" required></div>
                <div class="form-group"><label>Серийный номер:</label><input type="text" id="edit-dev-serial" value="${device.serial_number || ''}"></div>
                <div class="form-group"><label>Описание проблемы:</label><textarea id="edit-dev-problem" required>${device.problem_description}</textarea></div>
                <div class="form-group"><label>Комплектация:</label><textarea id="edit-dev-accessories">${device.accessories || ''}</textarea></div>

                <div class="form-group">
                    <label>Новая фотография (оставьте пустым, чтобы не менять):</label>
                    <input type="file" id="edit-dev-image" accept="image/*">
                </div>

                <div class="form-actions">
                    <button type="submit" class="btn-primary">Сохранить</button>
                    <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
                </div>
            </form>`;
        document.getElementById('edit-device-form').addEventListener('submit', (e) => saveDeviceChanges(e, deviceId));
        openModal();
    } catch (error) { alert('Ошибка загрузки данных устройства'); }
}

async function saveDeviceChanges(event, deviceId) {
    event.preventDefault();

    // Собираем данные в FormData (нужно для отправки файлов)
    const formData = new FormData();
    formData.append('device_type', document.getElementById('edit-dev-type').value);
    formData.append('brand', document.getElementById('edit-dev-brand').value);
    formData.append('model', document.getElementById('edit-dev-model').value);
    formData.append('serial_number', document.getElementById('edit-dev-serial').value || '');
    formData.append('problem_description', document.getElementById('edit-dev-problem').value);
    formData.append('accessories', document.getElementById('edit-dev-accessories').value || '');

    // Проверяем, прикрепил ли пользователь новую картинку
    const imageInput = document.getElementById('edit-dev-image');
    if (imageInput && imageInput.files[0]) {
        formData.append('file', imageInput.files[0]);
    }

    try {
        const response = await fetch(`${API_BASE}/devices/${deviceId}`, {
            method: 'PUT',
            // ВАЖНО: Мы не пишем 'Content-Type', браузер сам установит 'multipart/form-data'
            body: formData
        });

        if (response.ok) {
            closeModal();
            loadDevices();
            alert('Устройство успешно обновлено!');
        } else {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'Ошибка при обновлении');
        }
    } catch (error) {
        alert(`Ошибка при сохранении: ${error.message}`);
    }
}


async function deleteDevice(deviceId, deviceName) {
    if (!confirm(`Вы уверены, что хотите удалить устройство "${deviceName}"?`)) return;
    try {
        const response = await fetch(`${API_BASE}/devices/${deviceId}`, { method: 'DELETE' });
        if (response.ok) {
            loadDevices();
            alert('Устройство успешно удалено!');
        } else { throw new Error('Ошибка удаления устройства'); }
    } catch (error) { alert('Ошибка при удалении устройства'); }
}

async function viewClientDetails(clientId) {
    try {
        const data = await fetchData(`/clients/${clientId}/full`);
        const { client, devices } = data;

        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <div class="details-view">
                <h3>Карточка клиента: ${client.full_name}</h3>
                <div class="info-section">
                    <p><strong>ID:</strong> ${client.id}</p>
                    <p><strong>Телефон:</strong> ${client.phone}</p>
                    <p><strong>Email:</strong> ${client.email || 'Не указан'}</p>
                    <p><strong>Компания:</strong> ${client.company_name || 'Не указана'}</p>
                    <p><strong>Адрес:</strong> ${client.address || 'Не указан'}</p>
                    <p><strong>Дата регистрации:</strong> ${new Date(client.created_at).toLocaleString()}</p>
                </div>
                <hr>
                <h4>Список устройств клиента (${devices.length})</h4>
                <div class="sub-list">
                    ${devices.length > 0 ? devices.map(d => `
                        <div class="sub-item">
                            ${d.brand} ${d.model} (${d.device_type}) — SN: ${d.serial_number || 'б/н'}
                        </div>
                    `).join('') : '<p>Устройства не найдены</p>'}
                </div>
                <div class="form-actions">
                    <button class="btn-secondary" onclick="closeModal()">Закрыть</button>
                </div>
            </div>
        `;
        openModal();
    } catch (error) { alert('Ошибка при загрузке данных клиента'); }
}

async function viewDeviceDetails(deviceId) {
    try {
        const data = await fetchData(`/devices/${deviceId}/full`);
        const { device, client, orders } = data;

        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <div class="details-view">
                <h3>Устройство: ${device.brand} ${device.model}</h3>
                <div class="info-section">
                    <p><strong>Владелец:</strong> ${client ? client.full_name : 'Неизвестен'}</p>
                    <p><strong>Тип:</strong> ${device.device_type}</p>
                    <p><strong>S/N:</strong> ${device.serial_number || 'Не указан'}</p>
                    <p><strong>Комплектация:</strong> ${device.accessories || 'Не указана'}</p>
                    <p><strong>Описание проблемы:</strong> ${device.problem_description}</p>
                </div>
                <hr>
                <h4>История заказов (${orders.length})</h4>
                <div class="sub-list">
                    ${orders.length > 0 ? orders.map(o => `
                        <div class="sub-item status-${o.status}">
                            <strong>Заказ #${o.order_number}</strong> — ${getStatusText(o.status)}
                            (${new Date(o.created_at).toLocaleDateString()})
                        </div>
                    `).join('') : '<p>Заказов по этому устройству еще нет</p>'}
                </div>
                <div class="form-actions">
                    <button class="btn-secondary" onclick="closeModal()">Закрыть</button>
                </div>
            </div>
        `;
        openModal();
    } catch (error) { alert('Ошибка при загрузке данных устройства'); }
}

// ЗАМЕНИТЕ ВСЮ ФУНКЦИЮ НА ЭТУ
async function loadParts() {
    try {
        const parts = await fetchData('/parts/');
        const partsList = document.getElementById('parts-list');
        if (!partsList) return;

        // --- НАЧАЛО ИЗМЕНЕНИЙ ---

        // ИЗМЕНЕНИЕ 1: Используем ту же надежную логику определения ролей, что и в `checkAuth`
        const role = (currentUser.role || 'technician').toLowerCase().trim();
        const isAdmin = (role === 'admin' || role === 'администратор');
        const isStorekeeper = (role === 'storekeeper' || role === 'кладовщик');
        // Мастер — это любой, кто не админ и не кладовщик.
        const isMaster = !isAdmin && !isStorekeeper;
        // Кладовщиком также может быть и админ.
        const canManageStore = isAdmin || isStorekeeper;

        // --- КОНЕЦ ИЗМЕНЕНИЙ ---

        // Генерируем кнопку создания заявки для мастера внутри самого списка
        let masterBtnHTML = '';
        if (isMaster) {
            masterBtnHTML = `
                <div style="margin-bottom: 2rem; width: 100%; background: #fff3ed; padding: 1.5rem; border-radius: 8px; border: 1px dashed var(--accent-orange); text-align: center;">
                    <h3 style="margin-bottom: 10px; color: var(--accent-orange);">Запчасть отсутствует?</h3>
                    <button class="btn-primary" style="background-color: var(--accent-orange); font-size: 1.1rem; padding: 0.75rem 1.5rem;" onclick="showAddPurchaseRequestModal()">+ Создать заявку для кладовщика</button>
                </div>`;
        }

        if (parts.length === 0) {
            partsList.innerHTML = masterBtnHTML + '<p>На складе нет запчастей</p>';
            return;
        }

        const groupedParts = parts.reduce((acc, part) => {
            const cat = part.category || 'Разное';
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(part);
            return acc;
        }, {});

        let html = masterBtnHTML;

        for (const [category, items] of Object.entries(groupedParts)) {
            html += `<h3 style="width: 100%; margin-top: 1.5rem; margin-bottom: 1rem; border-bottom: 2px solid var(--border-light); padding-bottom: 0.5rem;">${category}</h3>`;
            html += `<div class="stats-grid" style="width: 100%;">`;

            items.forEach(part => {
                let actionButtons = '';
                const isZero = part.quantity <= 0;
                const zeroWarning = isZero ? `<div style="color: var(--accent-red); font-weight: bold; margin-top: 5px;">⚠️ Нет в наличии</div>` : '';
                const cardStyle = isZero ? `border: 2px solid var(--accent-red); background-color: #fef2f2;` : ``;

                // ИЗМЕНЕНИЕ 2: Упрощаем логику отображения кнопок
                if (isMaster) {
                    if (!isZero) {
                        actionButtons = `<div id="part-action-area-${part.id}" class="order-actions" style="margin-top: 15px;">
                                            <button class="btn-primary" onclick="showTakePartForm(${part.id}, ${part.quantity}, ${part.unit_cost})">Взять в работу</button>
                                         </div>`;
                    }
                } else if (canManageStore) { // Кладовщик или Админ
                    actionButtons = `<div class="order-actions" style="margin-top: 15px;">
                                        <button class="btn-secondary" onclick="editPart(${part.id})">Изменить</button>
                                        <button class="btn-danger" onclick="deletePart(${part.id})">Удалить</button>
                                     </div>`;
                }

                html += `
                <div class="stat-card" style="text-align: left; ${cardStyle}">
                    <h4>${part.part_name}</h4>
                    <p style="font-size: 0.9rem; color: var(--text-secondary);">Артикул: ${part.part_number || '—'}</p>
                    <div style="margin-top: 10px;">
                        <span style="font-size: 1.2rem; font-weight: bold; color: ${isZero ? 'var(--accent-red)' : 'var(--text-primary)'}">${part.quantity} шт.</span>
                        <span style="float: right; color: var(--accent-green);">${part.unit_cost} руб/ед.</span>
                    </div>
                    ${zeroWarning}
                    ${actionButtons}
                </div>
                `;
            });
            html += `</div>`;
        }
        partsList.innerHTML = html;
        partsList.classList.remove('stats-grid');

    } catch (error) { console.error('Error loading parts:', error); }
}

function showAddPartModal(defaultName = '', defaultQty = 0, linkedRequestId = null) {
    const modalBody = document.getElementById('modal-body');
    modalBody.innerHTML = `
        <h3>${linkedRequestId ? 'Оприходование детали по заявке' : 'Добавить запчасть на склад'}</h3>
        <form id="add-part-form">
            <div class="form-group"><label>Категория:</label>
                <select id="part-category" required>
                    <option value="Для телефонов">Для телефонов</option>
                    <option value="Для компьютеров">Для компьютеров</option>
                    <option value="Для ноутбуков">Для ноутбуков</option>
                    <option value="Расходники">Расходники</option>
                    <option value="Разное">Разное</option>
                </select>
            </div>
            <div class="form-group"><label>Название:</label><input type="text" id="part-name" value="${defaultName}" required></div>
            <div class="form-group"><label>Артикул/Номер:</label><input type="text" id="part-number"></div>
            <div class="form-group"><label>Количество:</label><input type="number" id="part-quantity" value="${defaultQty}" min="0" required></div>
            <div class="form-group"><label>Цена за единицу (руб):</label><input type="number" step="0.01" id="part-cost" value="0"></div>
            <div class="form-actions">
                <button type="submit" class="btn-primary">${linkedRequestId ? 'Оприходовать и завершить заявку' : 'Добавить'}</button>
                <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
            </div>
        </form>`;

    document.getElementById('add-part-form').addEventListener('submit', (e) => createPart(e, linkedRequestId));
    openModal();
}

async function createPart(event, linkedRequestId = null) {
    event.preventDefault();
    const partName = document.getElementById('part-name').value;
    const addedQty = parseInt(document.getElementById('part-quantity').value);

    // Проверяем, есть ли уже такая запчасть на складе
    const existingParts = await fetchData('/parts/');
    const duplicate = existingParts.find(p => p.part_name.toLowerCase() === partName.toLowerCase());

    const data = {
        category: document.getElementById('part-category').value,
        part_name: partName,
        part_number: document.getElementById('part-number').value,
        quantity: duplicate ? duplicate.quantity + addedQty : addedQty,
        unit_cost: parseFloat(document.getElementById('part-cost').value)
    };

    const method = duplicate ? 'PUT' : 'POST';
    const url = duplicate ? `${API_BASE}/parts/${duplicate.id}` : `${API_BASE}/parts/`;

    const response = await fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    if (response.ok) {
        if (linkedRequestId) {
            await updatePurchaseRequestStatus(linkedRequestId, 'completed');
            document.querySelector('[data-tab="completed-requests"]').click();
        } else {
            loadParts();
        }
        closeModal();
        alert('Запчасть успешно оприходована на склад!');
    }
}

async function deletePart(id) {
    if (!confirm('Удалить запись о запчасти?')) return;
    const response = await fetch(`${API_BASE}/parts/${id}`, { method: 'DELETE' });
    if (response.ok) loadParts();
}

/* ==========================================
   БЛОК УВЕДОМЛЕНИЙ
   ========================================== */
async function checkNotifications() {
    // Теперь уведомления могут получать все авторизованные пользователи
    if (!currentUser) return;

    try {
        const notifications = await fetchData(`/notifications/${currentUser.id}`);
        if (notifications && notifications.length > 0) {
            const notif = notifications[0];
            alert("🔔 Новое системное сообщение:\n\n" + notif.message);
            await fetch(`${API_BASE}/notifications/${notif.id}/read`, { method: 'PUT' });
        }
    } catch (error) {
        console.error('Ошибка проверки уведомлений:', error);
    }
}

/* ==========================================
   ШАГ 1: ЗАЯВКИ НА ЗАКУП (КЛАДОВЩИК)
   ========================================== */

async function loadPurchaseRequests() {
    try {
        // Загружаем новые и "заказанные" заявки
        const requestsNew = await fetchData('/purchase-requests/?status=new');
        const requestsOrdered = await fetchData('/purchase-requests/?status=ordered');
        const requests = [...requestsNew, ...requestsOrdered];

        const list = document.getElementById('purchase-requests-list');
        if (!list) return;

        if (requests.length === 0) {
            list.innerHTML = `<div class="no-orders"><p>Активных заявок нет</p></div>`;
            return;
        }

        const role = (currentUser.role || '').toLowerCase();
        const isStorekeeper = (role === 'storekeeper' || role === 'кладовщик' || role === 'admin');

        list.innerHTML = requests.map(req => {
            const isOrdered = req.status === 'ordered';
            const statusText = isOrdered ? 'Заказано у поставщика' : 'Ожидает закупа';
            const statusClass = isOrdered ? 'status-in_progress' : 'status-new';

            let buttons = '';
            if (isStorekeeper) {
                if (!isOrdered) {
                    buttons = `
                        <button class="btn-primary" onclick="goToSuppliersForRequest(${req.id})">Закупка (Выбрать поставщика)</button>
                        <button class="btn-danger" onclick="updatePurchaseRequestStatus(${req.id}, 'rejected')">Отклонить</button>
                    `;
                } else {
                    buttons = `
                        <button class="btn-primary" style="background: var(--accent-green);" onclick="receiveRequest(${req.id}, '${req.part_name}', ${req.quantity})">Оприходована (Поступила на склад)</button>
                    `;
                }
            }

            return `
            <div class="order-card ${statusClass}">
                <div class="order-header">
                    <div>
                        <h4>Заявка: ${req.part_name}</h4>
                        <span class="order-date">Мастер: ${req.technician_name} | Дата: ${new Date(req.created_at).toLocaleDateString()}</span>
                    </div>
                    <span class="status-badge ${statusClass}">${statusText}</span>
                </div>
                <div class="order-details">
                    <p><strong>Тип устройства:</strong> ${req.device_type || 'Не указан'}</p>
                    <p><strong>Необходимое количество:</strong> ${req.quantity} шт.</p>
                </div>
                <div class="order-actions">
                    ${buttons}
                </div>
            </div>
            `;
        }).join('');
    } catch (error) { console.error('Ошибка загрузки заявок:', error); }
}

function goToSuppliersForRequest(reqId) {
    pendingPurchaseReqId = reqId; // Сохраняем ID заявки
    document.querySelector('[data-tab="suppliers"]').click(); // Переходим во вкладку
    alert('Выберите поставщика для осуществления закупки.');
}

function receiveRequest(reqId, partName, quantity) {
    showAddPartModal(partName, quantity, reqId);
}

async function loadCompletedRequests() {
    try {
        const requests = await fetchData('/purchase-requests/');
        const completedReqs = requests.filter(r => r.status === 'completed' || r.status === 'rejected');

        const list = document.getElementById('completed-requests-list');
        if (!list) return;

        if (completedReqs.length === 0) {
            list.innerHTML = `<div class="no-orders"><p>Архив заявок пуст</p></div>`;
            return;
        }

        const role = (currentUser.role || '').toLowerCase();
        const isStorekeeper = (role === 'storekeeper' || role === 'кладовщик' || role === 'admin');

        list.innerHTML = completedReqs.map(req => `
            <div class="order-card status-${req.status === 'completed' ? 'completed' : 'cancelled'}" style="opacity: 0.8;">
                <div class="order-header">
                    <h4>${req.part_name}</h4>
                    <span class="status-badge status-${req.status === 'completed' ? 'completed' : 'cancelled'}">
                        ${req.status === 'completed' ? 'Оприходовано' : 'Отклонено'}
                    </span>
                </div>
                <div class="order-details">
                    <p><strong>Количество:</strong> ${req.quantity} шт.</p>
                    <p><strong>Дата закрытия:</strong> ${new Date(req.updated_at).toLocaleDateString()}</p>
                </div>
                ${isStorekeeper ? `
                <div class="order-actions">
                    <button class="btn-secondary" onclick="updatePurchaseRequestStatus(${req.id}, 'new'); document.querySelector('[data-tab=\'purchase-requests\']').click();">Вернуть в активные</button>
                </div>` : ''}
            </div>
        `).join('');
    } catch (error) { console.error('Ошибка загрузки архива заявок:', error); }
}

async function showAddPurchaseRequestModal() {
    const modalBody = document.getElementById('modal-body');
    // Сначала показываем загрузку, пока получаем данные
    modalBody.innerHTML = `<h3>Загрузка списка устройств...</h3>`;
    openModal();

    try {
        // Загружаем только те устройства, у которых нет "завершенных" заказов
        const devices = await fetchData('/devices/?hide_completed=true');

        let deviceOptions = '<option value="">-- Выберите устройство --</option>';
        if (devices.length > 0) {
            deviceOptions += devices.map(d =>
                // В value мы подставляем строку "Бренд Модель", т.к. бэкенд ждет строку
                `<option value="${d.brand} ${d.model}">
                   ${d.brand} ${d.model} (SN: ${d.serial_number || 'б/н'})
                 </option>`
            ).join('');
        } else {
            deviceOptions = '<option value="">Нет активных устройств в работе</option>';
        }

        // Теперь рендерим полную форму с выпадающим списком
        modalBody.innerHTML = `
            <h3>Запрос детали у кладовщика</h3>
            <form id="add-request-form">
                <div class="form-group">
                    <label>Для какого устройства?</label>
                    <select id="req-device-type" required>
                        ${deviceOptions}
                    </select>
                </div>
                <div class="form-group">
                    <label>Название запчасти:</label>
                    <input type="text" id="req-part-name" required placeholder="Например: Дисплей iPhone 11 Pro">
                </div>
                <div class="form-group">
                    <label>Количество (шт.):</label>
                    <input type="number" id="req-quantity" value="1" min="1" required>
                </div>
                <div class="form-actions">
                    <button type="submit" class="btn-primary">Отправить кладовщику</button>
                    <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
                </div>
            </form>`;
        document.getElementById('add-request-form').addEventListener('submit', createPurchaseRequest);
    } catch (error) {
        modalBody.innerHTML = `<p class="error">Ошибка: Не удалось загрузить список устройств. Обновите страницу.</p>`;
        console.error("Ошибка загрузки устройств для формы заявки:", error);
    }
}

async function createPurchaseRequest(event) {
    event.preventDefault();
    try {
        const formData = {
            // ДОБАВЛЯЕМ эту строку, чтобы взять значение из select
            device_type: document.getElementById('req-device-type').value,
            part_name: document.getElementById('req-part-name').value,
            quantity: parseInt(document.getElementById('req-quantity').value),
            technician_id: currentUser.id
        };
        const response = await fetch(`${API_BASE}/purchase-requests/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        });
        if (response.ok) {
            closeModal();
            alert('Заявка успешно отправлена кладовщику!');
        } else {
            throw new Error('Ошибка создания заявки');
        }
    } catch (error) { alert('Ошибка при создании заявки'); }
}

async function updatePurchaseRequestStatus(reqId, newStatus) {
    const actionText = newStatus === 'completed' ? 'закуплена' : 'отклонена';
    if (!confirm(`Подтвердите действие: деталь ${actionText}?`)) return;

    try {
        const response = await fetch(`${API_BASE}/purchase-requests/${reqId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        if (response.ok) {
            loadPurchaseRequests();
            alert('Статус заявки успешно обновлен.');
        } else throw new Error('Ошибка обновления заявки');
    } catch (error) { alert('Ошибка связи с сервером.'); }
}

/* ==========================================
   ШАГ 2: СВОБОДНЫХ ЗАКАЗЫ И РАБОТА (МАСТЕР)
   ========================================== */

// Загрузка "Новых" заказов (Свободные заказы)
async function loadFreeOrders() {
    try {
        const orders = await fetchData('/repair-orders/?status=new&sort_by=created_at&sort_order=desc');
        const list = document.getElementById('free-orders-list');
        if (!list) return;

        if (orders.length === 0) {
            list.innerHTML = `<div class="no-orders"><p>Нет свободных заказов</p></div>`;
            return;
        }

        list.innerHTML = orders.map(order => `
            <div class="order-card status-new">
                <div class="order-header">
                    <h4>Заказ #${order.order_number}</h4>
                    <span class="status-badge status-new">Новый</span>
                </div>
                <div class="order-details">
                    <p><strong>Создан:</strong> ${new Date(order.created_at).toLocaleString()}</p>
                    <p><strong>Проблема:</strong> ${order.diagnosis || 'Требуется диагностика'}</p>
                </div>
                <div class="order-actions">
                    <button class="btn-primary" onclick="takeOrder(${order.id})">Взять в работу</button>
                    <button class="btn-secondary" onclick="viewOrderFullDetails(${order.id})">Подробнее</button>
                </div>
            </div>
        `).join('');
    } catch (error) { console.error('Ошибка загрузки свободных заказов:', error); }
}

// Мастер берет заказ на себя
async function takeOrder(orderId) {
    if (!confirm('Взять этот заказ в работу?')) return;
    try {
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                status: 'in_progress',
                technician_id: currentUser.id,
                modifier_name: currentUser.full_name || currentUser.username
            })
        });
        if (response.ok) {
            loadFreeOrders();
            loadDashboard();
            alert('Заказ успешно взят в работу! Он перемещен во вкладку "Заказы в работе".');
        } else throw new Error('Ошибка обновления');
    } catch (error) { alert('Ошибка при взятии заказа.'); }
}

// Загрузка заказов конкретного мастера (В работе)
async function loadMyOrders() {
    try {
        // Загружаем заказы в статусе IN_PROGRESS, принадлежащие только текущему мастеру
        const orders = await fetchData(`/repair-orders/?status=in_progress&technician_id=${currentUser.id}`);
        const list = document.getElementById('my-orders-list');
        if (!list) return;

        if (orders.length === 0) {
            list.innerHTML = `<div class="no-orders"><p>У вас нет заказов в работе</p></div>`;
            return;
        }

        list.innerHTML = orders.map(order => `
            <div class="order-card status-in_progress">
                <div class="order-header">
                    <h4>Заказ #${order.order_number}</h4>
                    <span class="status-badge status-in_progress">В работе</span>
                </div>
                <div class="order-details">
                    <p><strong>Взят в работу:</strong> ${new Date(order.updated_at).toLocaleString()}</p>
                    <p><strong>Текущая диагностика:</strong> ${order.diagnosis || 'Не указана'}</p>
                </div>
                <div class="order-actions">
                    <button class="btn-primary" onclick="editOrder(${order.id})">Редактировать / Завершить</button>
                    <button class="btn-secondary" onclick="showTransferModal(${order.id}, '${order.order_number}')">Передать заказ</button>
                </div>
            </div>
        `).join('');
    } catch (error) { console.error('Ошибка загрузки личных заказов:', error); }
}

// Модальное окно передачи заказа
async function transferOrder(event, orderId, orderNumber) {
    event.preventDefault();
    const select = document.getElementById('transfer-tech-id');
    const newTechId = select.value;
    const newTechName = select.options[select.selectedIndex].text;

    if (!confirm(`Точно передать заказ мастеру: ${newTechName}?`)) return;

    try {
        // 1. Меняем техника в заказе
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                technician_id: parseInt(newTechId),
                modifier_name: currentUser.full_name || currentUser.username
            })
        });

        if (response.ok) {
            // 2. Отправляем уведомление новому мастеру
            const senderName = currentUser.full_name || currentUser.username;
            await fetch(`${API_BASE}/notifications/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: parseInt(newTechId),
                    message: `Мастер ${senderName} передал вам заказ #${orderNumber}. Он появился у вас во вкладке "Заказы в работе".`
                })
            });

            closeModal();
            loadMyOrders();
            alert('Заказ успешно передан!');
        } else {
            const errData = await response.json();
            throw new Error(errData.detail || 'Сервер отклонил передачу заказа');
        }
    } catch (error) {
        alert(`Ошибка при передаче: ${error.message}`);
    }
}

// Функция передачи заказа и отправки Push-уведомления
async function transferOrder(event, orderId, orderNumber) {
    event.preventDefault();
    const newTechId = document.getElementById('transfer-tech-id').value;
    const newTechName = document.getElementById('transfer-tech-id').options[document.getElementById('transfer-tech-id').selectedIndex].text;

    if (!confirm(`Точно передать заказ мастеру: ${newTechName}?`)) return;

    try {
        // 1. Меняем техника в заказе
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                technician_id: parseInt(newTechId),
                modifier_name: currentUser.full_name || currentUser.username
            })
        });

        if (response.ok) {
            // 2. Отправляем уведомление новому мастеру
            const senderName = currentUser.full_name || currentUser.username;
            await fetch(`${API_BASE}/notifications/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: parseInt(newTechId),
                    message: `Мастер ${senderName} передал вам заказ #${orderNumber}. Он появился у вас во вкладке "Заказы в работе".`
                })
            });

            closeModal();
            loadMyOrders();
            alert('Заказ успешно передан!');
        }
    } catch (error) { alert('Ошибка при передаче заказа.'); }
}

/* ==========================================
   ШАГ 3: ВЗЯТИЕ И ВОЗВРАТ ЗАПЧАСТЕЙ (МАСТЕР)
   ========================================== */

// Показываем инпуты вместо кнопки "Взять в работу"
async function showTakePartForm(partId, maxQty, unitCost) {
    try {
        // Загружаем заказы мастера, которые сейчас в работе
        const myOrders = await fetchData(`/repair-orders/?status=in_progress&technician_id=${currentUser.id}`);
        const actionArea = document.getElementById(`part-action-area-${partId}`);

        if (myOrders.length === 0) {
            alert("У вас нет активных заказов 'В работе', куда можно было бы добавить эту запчасть.");
            return;
        }

        const optionsHtml = myOrders.map(o => `<option value="${o.id}">Заказ #${o.order_number}</option>`).join('');

        actionArea.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 0.5rem; margin-top: 10px;">
                <input type="number" id="take-qty-${partId}" max="${maxQty}" min="1" value="1" style="padding: 0.5rem; border: 1px solid var(--border-light); border-radius: 4px;" placeholder="Кол-во">
                <select id="take-order-${partId}" style="padding: 0.5rem; border: 1px solid var(--border-light); border-radius: 4px;">
                    ${optionsHtml}
                </select>
                <div style="display: flex; gap: 0.5rem;">
                    <button class="btn-primary" onclick="confirmTakePart(${partId}, ${maxQty})">Подтвердить</button>
                    <button class="btn-secondary" onclick="loadParts()">Отмена</button>
                </div>
            </div>
        `;
    } catch (error) {
        console.error(error);
        alert('Ошибка при загрузке ваших заказов.');
    }
}

// Отправляем запрос на списание со склада и добавление в заказ
async function confirmTakePart(partId, maxQty) {
    const qtyInput = document.getElementById(`take-qty-${partId}`).value;
    const orderId = document.getElementById(`take-order-${partId}`).value;
    const quantity = parseInt(qtyInput);

    if (quantity > maxQty) {
        alert("Ошибка: Недостаточно запчастей на складе!");
        return;
    }

    if (quantity < 1 || isNaN(quantity)) {
        alert("Укажите корректное количество.");
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}/parts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ part_id: partId, quantity: quantity })
        });

        if (response.ok) {
            alert('Запчасть успешно добавлена в заказ, стоимость обновлена!');
            loadParts(); // Обновляем склад
            loadMyOrders(); // Обновляем список заказов (чтобы обновилась цена)
        } else {
            const err = await response.json();
            throw new Error(err.detail || 'Ошибка добавления');
        }
    } catch (error) {
        alert(error.message);
    }
}

async function loadSuppliers() {
    try {
        const suppliers = await fetchData('/suppliers/');
        const list = document.getElementById('suppliers-list');

        let html = `<button class="btn-primary" onclick="showAddSupplierModal()" style="margin-bottom: 1rem;">+ Добавить поставщика</button><br>`;

        if (suppliers.length === 0) {
            list.innerHTML = html + '<p>Поставщики не найдены.</p>';
            return;
        }

        html += `<div class="stats-grid">` + suppliers.map(sup => {
            // Экранируем кавычки, чтобы не ломался HTML
            const safeName = sup.name.replace(/"/g, '&quot;').replace(/'/g, "\\'");
            return `
            <div class="stat-card" style="text-align: left;">
                <h4>${sup.name}</h4>
                <p style="font-size: 0.9rem; margin-bottom: 1rem;">${sup.contact_info || 'Контакты не указаны'}</p>
                <button class="btn-primary" onclick="showPurchaseFromSupplierModal(${sup.id}, '${safeName}')">Закупить</button>
            </div>
            `
        }).join('') + `</div>`;

        list.innerHTML = html;
    } catch (error) { console.error('Ошибка загрузки поставщиков', error); }
}

function showAddSupplierModal() {
    const modalBody = document.getElementById('modal-body');
    modalBody.innerHTML = `
        <h3>Новый поставщик</h3>
        <form id="add-sup-form">
            <div class="form-group"><label>Название:</label><input type="text" id="sup-name" required></div>
            <div class="form-group"><label>Контакты:</label><textarea id="sup-contacts"></textarea></div>
            <div class="form-actions"><button type="submit" class="btn-primary">Сохранить</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
        </form>`;
    document.getElementById('add-sup-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = { name: document.getElementById('sup-name').value, contact_info: document.getElementById('sup-contacts').value };
        const res = await fetch(`${API_BASE}/suppliers/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if(res.ok) { closeModal(); loadSuppliers(); }
    });
    openModal();
}

async function showPurchaseFromSupplierModal(supplierId, supplierName) {
    try {
        const requests = await fetchData('/purchase-requests/?status=new');
        let options = '<option value="">-- Выберите заявку --</option>';

        requests.forEach(req => {
            const isSelected = req.id === pendingPurchaseReqId ? 'selected' : '';
            options += `<option value="${req.id}" data-qty="${req.quantity}" data-dev="${req.device_type}" data-part="${req.part_name}" ${isSelected}>Заявка #${req.id} - ${req.part_name}</option>`;
        });

        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <h3>Закупка у поставщика: ${supplierName}</h3>
            <form id="purchase-sup-form">
                <div class="form-group">
                    <label>Выберите заявку мастера:</label>
                    <select id="sel-req" required onchange="autoFillSupplierForm()">
                        ${options}
                    </select>
                </div>
                <div class="form-group"><label>Устройство:</label><input type="text" id="auto-dev" readonly disabled></div>
                <div class="form-group"><label>Наименование запчасти:</label><input type="text" id="auto-part" readonly disabled></div>
                <div class="form-group"><label>Количество:</label><input type="number" id="auto-qty" readonly disabled></div>

                <div class="form-actions">
                    <button type="submit" class="btn-primary">Сформировать накладную и Заказать</button>
                    <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
                </div>
            </form>`;

        document.getElementById('purchase-sup-form').addEventListener('submit', (e) => submitPurchaseToSupplier(e));

        // Автоматически заполняем поля, если заявка была передана через кнопку "Закупка"
        if(pendingPurchaseReqId) autoFillSupplierForm();
        openModal();
    } catch (error) { alert('Ошибка загрузки заявок.'); }
}

// Автозаполнение полей при выборе заявки
function autoFillSupplierForm() {
    const select = document.getElementById('sel-req');
    const option = select.options[select.selectedIndex];
    if (!option.value) return;

    document.getElementById('auto-dev').value = option.getAttribute('data-dev') || 'Не указан';
    document.getElementById('auto-part').value = option.getAttribute('data-part');
    document.getElementById('auto-qty').value = option.getAttribute('data-qty');
}

// Отправка заявки поставщику (PDF + смена статуса)
async function submitPurchaseToSupplier(event) {
    event.preventDefault();
    const reqId = document.getElementById('sel-req').value;
    if (!reqId) return;

    try {
        // 1. Меняем статус на "ordered" (Заказано)
        const response = await fetch(`${API_BASE}/purchase-requests/${reqId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'ordered' })
        });

        if (response.ok) {
            // 2. Скачиваем PDF накладную
            await exportDocument('waybill', reqId, 'pdf');
            closeModal();
            loadPurchaseRequests(); // Обновляем списки
            alert('Накладная успешно сформирована. Ожидаем доставку на склад!');
            // Переключаем обратно на заявки
            document.querySelector('[data-tab="purchase-requests"]').click();
        }
    } catch (error) { alert('Ошибка при оформлении заказа.'); }
}

async function editPart(partId) {
    try {
        const parts = await fetchData('/parts/');
        const part = parts.find(p => p.id === partId);
        if(!part) return;

        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <h3>Редактировать запчасть</h3>
            <form id="edit-part-form">
                <div class="form-group"><label>Категория:</label><input type="text" id="edit-part-cat" value="${part.category}" required></div>
                <div class="form-group"><label>Название:</label><input type="text" id="edit-part-name" value="${part.part_name}" required></div>
                <div class="form-group"><label>Количество:</label><input type="number" id="edit-part-qty" value="${part.quantity}" min="0" required></div>
                <div class="form-group"><label>Цена (руб):</label><input type="number" step="0.01" id="edit-part-cost" value="${part.unit_cost}"></div>
                <div class="form-actions"><button type="submit" class="btn-primary">Сохранить</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
            </form>`;

        document.getElementById('edit-part-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const data = {
                category: document.getElementById('edit-part-cat').value,
                part_name: document.getElementById('edit-part-name').value,
                part_number: part.part_number,
                quantity: parseInt(document.getElementById('edit-part-qty').value),
                unit_cost: parseFloat(document.getElementById('edit-part-cost').value)
            };
            const res = await fetch(`${API_BASE}/parts/${partId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
            if(res.ok) { closeModal(); loadParts(); }
        });
        openModal();
    } catch(e) {}
}

async function removePartFromOrder(orderId, orderPartId) {
    if (!confirm('Отсоединить эту запчасть от заказа и вернуть её на склад? Стоимость заказа будет пересчитана.')) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}/parts/${orderPartId}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            alert('Запчасть успешно возвращена на склад!');
            // Перезагружаем модальное окно заказа, чтобы увидеть новую цену
            editOrder(orderId);
            // Обновляем список заказов и склад в фоне
            loadMyOrders();
            loadParts();
        } else {
            throw new Error('Ошибка возврата запчасти');
        }
    } catch (error) {
        alert('Произошла ошибка при возврате запчасти.');
    }
}
async function loadAnalytics() {
    try {
        // 1. Загрузка цифр
        const data = await fetchData('/stats/analytics');
        const grid = document.getElementById('analytics-grid');
        grid.innerHTML = `
            <div class="stat-card"><h3>Выручка (завершенные)</h3><p style="color: var(--accent-green); font-size: 2rem;">${data.total_revenue} ₽</p></div>
            <div class="stat-card"><h3>Всего заказов</h3><p style="font-size: 2rem;">${data.total_orders}</p></div>
            <div class="stat-card"><h3>Выполнено</h3><p style="font-size: 2rem;">${data.completed_orders}</p></div>
            <div class="stat-card"><h3>% Завершения</h3><p style="color: var(--accent-blue); font-size: 2rem;">${data.conversion_rate}%</p></div>
        `;

        // 2. Загрузка данных для графиков (получаем все заказы)
        const allOrders = await fetchData('/repair-orders/?limit=1000');
        const services = await fetchData('/services/');

        // Подсчет статусов
        const statusCounts = { 'new': 0, 'in_progress': 0, 'completed': 0, 'cancelled': 0 };
        const serviceCounts = {};

        allOrders.forEach(o => {
            if (statusCounts[o.status] !== undefined) statusCounts[o.status]++;
            // Считаем популярность услуг
            if (o.service_id) {
                const srv = services.find(s => s.id === o.service_id);
                if (srv) {
                    serviceCounts[srv.name] = (serviceCounts[srv.name] || 0) + 1;
                }
            }
        });

        // Отрисовка графика "Статусы" (Pie Chart)
        const ctxStatus = document.getElementById('statusChart').getContext('2d');
        if (statusChartInstance) statusChartInstance.destroy();
        statusChartInstance = new Chart(ctxStatus, {
            type: 'doughnut',
            data: {
                labels: ['Новые', 'В работе', 'Завершенные', 'Отмененные'],
                datasets: [{
                    data: [statusCounts.new, statusCounts.in_progress, statusCounts.completed, statusCounts.cancelled],
                    backgroundColor: ['#3b82f6', '#f97316', '#22c55e', '#ef4444'],
                    borderWidth: 0
                }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });

        // Отрисовка графика "Услуги" (Bar Chart)
        const ctxServices = document.getElementById('servicesChart').getContext('2d');
        if (servicesChartInstance) servicesChartInstance.destroy();

        // Сортируем топ услуг
        const sortedServices = Object.keys(serviceCounts).sort((a,b) => serviceCounts[b] - serviceCounts[a]).slice(0, 5);
        const serviceData = sortedServices.map(name => serviceCounts[name]);

        servicesChartInstance = new Chart(ctxServices, {
            type: 'bar',
            data: {
                labels: sortedServices,
                datasets: [{
                    label: 'Количество заказов',
                    data: serviceData,
                    backgroundColor: '#8b5cf6',
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
                plugins: { legend: { display: false } }
            }
        });

    } catch (error) { console.error('Ошибка загрузки аналитики', error); }
}

async function loadServices() {
    try {
        const services = await fetchData('/services/');
        const grid = document.getElementById('services-grid');
        grid.innerHTML = services.map(s => `
            <div class="stat-card" style="text-align: left;">
                <h4>${s.name}</h4>
                <p style="font-size: 1.2rem; font-weight: bold; color: var(--accent-blue); margin-top: 10px;">${s.price} руб.</p>
            </div>
        `).join('');
    } catch (e) { console.error(e); }
}

function showAddServiceModal() {
    const modalBody = document.getElementById('modal-body');
    modalBody.innerHTML = `
        <h3>Добавить услугу в прайс-лист</h3>
        <form id="add-service-form">
            <div class="form-group"><label>Название услуги:</label><input type="text" id="srv-name" required></div>
            <div class="form-group"><label>Базовая стоимость (руб):</label><input type="number" step="0.01" id="srv-price" required></div>
            <div class="form-actions"><button type="submit" class="btn-primary">Сохранить</button><button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button></div>
        </form>`;
    document.getElementById('add-service-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await fetch(`${API_BASE}/services/`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: document.getElementById('srv-name').value, price: parseFloat(document.getElementById('srv-price').value) })
        });
        closeModal(); loadServices();
    });
    openModal();
}

// ==========================================
// ФУНКЦИИ ДЛЯ ПЕРЕДАЧИ ЗАКАЗА ДРУГОМУ МАСТЕРУ
// ==========================================

async function showTransferModal(orderId, orderNumber) {
    try {
        const technicians = await fetchData('/users/technicians');
        // Убираем самого себя из выпадающего списка
        const otherTechs = technicians.filter(t => t.id !== currentUser.id);

        if (otherTechs.length === 0) {
            alert('Нет других доступных мастеров для передачи заказа.');
            return;
        }

        const modalBody = document.getElementById('modal-body');
        modalBody.innerHTML = `
            <h3>Передача заказа #${orderNumber}</h3>
            <form id="transfer-order-form">
                <div class="form-group">
                    <label>Выберите мастера:</label>
                    <select id="transfer-tech-id" required>
                        <option value="">-- Выберите --</option>
                        ${otherTechs.map(t => `<option value="${t.id}">${t.full_name || t.username}</option>`).join('')}
                    </select>
                </div>
                <div class="form-actions">
                    <button type="submit" class="btn-primary">Передать</button>
                    <button type="button" class="btn-secondary" onclick="closeModal()">Отмена</button>
                </div>
            </form>
        `;
        document.getElementById('transfer-order-form').addEventListener('submit', (e) => transferOrder(e, orderId, orderNumber));
        openModal();
    } catch (error) {
        alert('Ошибка загрузки списка мастеров');
        console.error(error);
    }
}

async function transferOrder(event, orderId, orderNumber) {
    event.preventDefault();
    const select = document.getElementById('transfer-tech-id');
    const newTechId = select.value;
    const newTechName = select.options[select.selectedIndex].text;

    if (!confirm(`Точно передать заказ мастеру: ${newTechName}?`)) return;

    try {
        // 1. Меняем техника в заказе
        const response = await fetch(`${API_BASE}/repair-orders/${orderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                technician_id: parseInt(newTechId),
                modifier_name: currentUser.full_name || currentUser.username
            })
        });

        if (response.ok) {
            // 2. Отправляем уведомление новому мастеру
            const senderName = currentUser.full_name || currentUser.username;
            await fetch(`${API_BASE}/notifications/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: parseInt(newTechId),
                    message: `Мастер ${senderName} передал вам заказ #${orderNumber}. Он появился у вас во вкладке "Заказы в работе".`
                })
            });

            closeModal();
            loadMyOrders();
            alert('Заказ успешно передан!');
        } else {
            const errData = await response.json();
            throw new Error(errData.detail || 'Сервер отклонил передачу заказа');
        }
    } catch (error) {
        alert(`Ошибка при передаче: ${error.message}`);
    }
}

console.log('Repair Management System work');