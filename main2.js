const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const { google } = require('googleapis');

// Путь к файлу с ключами Google API
const keys = require('./google_keys.json');

// Инициализация аутентификации
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const auth = new google.auth.GoogleAuth({
  credentials: keys,
  scopes: SCOPES,
});

// Авторизация в Google API
async function authorize() {
  try {
    const client = await auth.getClient();
    console.log('Google API authentication successful.');
    return client;
  } catch (error) {
    console.error('Error during Google API authentication:', error);
  }
}

// Функция для проверки наличия товара с использованием Selenium
async function checkProductAvailability(url) {
  let driver;

  try {
    // Запускаем браузер Chrome через Selenium 
    const options = new chrome.Options();
    
    driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .build();

    // Переходим на нужный URL
    await driver.get(url);

    // Проверяем количество товаров
    try {
      const totalItemsElement = await driver.wait(
          until.elementLocated(By.css('span[data-link*="pagerModel.totalItems"]')),
          60000 // Ждём до 60 секунд
      );

      console.log('Ждём 1 секунду для стабилизации страницы...');
      await driver.sleep(1000);

      const totalItemsText = await totalItemsElement.getText();
      const totalItems = parseInt(totalItemsText.replace(/\D/g, ''), 10) || 0;

      console.log(`Количество товаров на странице: ${totalItems}`);

      return totalItems === 0; // true - товаров нет, false - товары есть
    } catch (e) {
      console.log('Ошибка при получении количества товаров:', e.toString());
      return false; // Если ошибка, считаем, что товары есть
    }
  } finally {
    if (driver) {
      await driver.quit();
    }
  }
}

// Основная функция для обработки данных из Google Sheets
async function checkAndDeleteProducts() {
  const startTime = Date.now(); // Запоминаем время начала

  try {
    console.log('Получаем данные из Google Sheets...');

    const client = await authorize();
    const sheets = google.sheets({ version: 'v4', auth: client });

    const spreadsheetId = '1Sss7aGVpjUpU4GZm01r1vcYKdfoiFexp0W_Q4hALyA0';
    const range = 'DB!A2:P';

    // Получаем все данные
    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
    const data = res.data.values || [];

    console.log('Всего строк в DB:', data.length);

    const rowsToDelete = [];

    for (let i = 0; i < data.length; i++) {
      const rowIndex = i + 2; // Учитываем заголовок
      const url = data[i][1];

      console.log(`Обрабатываем строку #${rowIndex}: ${url}`);

      if (url) {
        const productUnavailable = await checkProductAvailability(url);

        if (productUnavailable) {
          console.log(`Строка #${rowIndex}: Товар отсутствует, переносим в Deleted...`);

          // Копируем строку в "Deleted"
          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: 'Deleted!A:P', // Указываем только столбцы, без конкретных строк
            valueInputOption: 'RAW',
            resource: { values: [data[i]] },
          });

          rowsToDelete.push(rowIndex);
        } else {
          console.log(`Строка #${rowIndex}: Товар найден, оставляем.`);
        }
      } else {
        console.log(`Строка #${rowIndex}: Пропущена (нет URL).`);
      }
    }

    console.log('Всего строк на удаление:', rowsToDelete.length);

    // Удаляем строки (очищаем содержимое)
    for (const rowIndex of rowsToDelete.reverse()) {
      console.log(`Очищаем строку #${rowIndex}...`);

      await sheets.spreadsheets.values.clear({
        spreadsheetId,
        range: `DB!A${rowIndex}:P${rowIndex}`,
      });
    }

    console.log('Обработка завершена!');
  } catch (error) {
    console.error('Ошибка при выполнении основного процесса:', error);
  } finally {
    const endTime = Date.now();
    const elapsedTime = ((endTime - startTime) / 1000).toFixed(2); // Перевод в секунды
    console.log(`Время выполнения скрипта: ${elapsedTime} сек.`);
  }
}

// Запускаем основной процесс
checkAndDeleteProducts().catch(console.error);
