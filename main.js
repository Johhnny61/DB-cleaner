const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const { google } = require('googleapis');
const keys = require('./google_keys.json');

const startRow = parseInt(process.argv[2], 10) || 2;
const endRow = parseInt(process.argv[3], 10) || 1000;

console.log(`Обрабатываем строки с ${startRow} по ${endRow}`);

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const auth = new google.auth.GoogleAuth({ credentials: keys, scopes: SCOPES });

async function authorize() {
  try {
    const client = await auth.getClient();
    console.log('Google API authentication successful.');
    return client;
  } catch (error) {
    console.error('Error during Google API authentication:', error);
  }
}

async function setupDriver() {
  const options = new chrome.Options();
  options.addArguments('--window-size=800,800'); // Размер окна браузера
  options.addArguments('--disable-blink-features=AutomationControlled'); // Обход детекторов бота
  // options.addArguments('--blink-settings=imagesEnabled=false'); // Вимкнути завантаження зображень
  const driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  return driver;
}

async function acceptCookies(driver) {
  try {
    const cookiesButton = await driver.wait(
      until.elementLocated(By.css('.cookies__btn')),
      1000 // Тайм-аут 3 секунды
    );
    await cookiesButton.click();
    console.log('Cookies приняты.');
    await driver.sleep(1000);
  } catch (e) {
    // console.log('Cookies уже приняты или кнопка отсутствует.');
  }
}

async function checkProductAvailability(driver, url) {
  try {
    await driver.get(url);
    await acceptCookies(driver);

    let categories = [];

    // Проверяем количество товаров
    try {
      const totalItemsElement = await driver.wait(
        until.elementLocated(By.css('span[data-link*="pagerModel.totalItems"]')),
        60000
      );
      await driver.sleep(1000);
      const totalItemsText = await totalItemsElement.getText();
      const totalItems = parseInt(totalItemsText.replace(/\D/g, ''), 10) || 0;
      console.log(`Количество товаров на странице: ${totalItems}`);
      if (totalItems <= 5) {
        return { unavailable: true, categories };
      }
    } catch (e) {
      console.log('Ошибка при получении количества товаров:', e.toString());
      return { unavailable: true, categories: [] };
    }

    // Открываем категории
    try {
      const categoryButton = await driver.wait(
        until.elementLocated(By.css('.dropdown-filter__btn.dropdown-filter__btn--xsubject')),
        1000
      );
      await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", categoryButton);
      // await driver.sleep(500); // Небольшая задержка перед кликом
      await categoryButton.click();
      await driver.sleep(250);

      const categoryElements = await driver.findElements(By.css('.checkbox-with-text__text'));
      categories = await Promise.all(categoryElements.map(async (el) => await el.getText()));
      console.log(`Категории: ${categories.join(', ')}`);
    } catch (e) {
      console.log('Не удалось получить категории:', e.toString());
    }

    return { unavailable: false, categories };
  } catch (error) {
    console.error('Ошибка при обработке страницы:', error);
    return { unavailable: true, categories: [] };
  }
}

async function checkAndDeleteProducts() {
  const startTime = Date.now();
  let driver = null;

  try {
    console.log('Получаем данные из Google Sheets...');
    const client = await authorize();
    const sheets = google.sheets({ version: 'v4', auth: client });

    const spreadsheetId = '1Sss7aGVpjUpU4GZm01r1vcYKdfoiFexp0W_Q4hALyA0';
    const range = `DB!A${startRow}:P${endRow}`;

    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
    const data = res.data.values || [];
    console.log(data)
    console.log(`Обработаем ${data.length} строк...`);
    driver = await setupDriver();

    for (let i = 0; i < data.length; i++) {
      const rowIndex = startRow + i;
      const url = data[i][1];
      if (!url) {
        console.log(`Строка #${rowIndex} пропущена (нет URL).`);
        continue;
      }

      console.log(`Проверяем строку #${rowIndex}: ${url}`);
      const { unavailable, categories } = await checkProductAvailability(driver, url);

      if (categories.length > 0) {
        console.log(`Записываем категории в строку #${rowIndex}`);
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `DB!K${rowIndex}`,
          valueInputOption: 'RAW',
          resource: { values: [[categories.join(', ')]] },
        });
      }

      if (unavailable) {
        console.log(`Строка #${rowIndex}: Товар отсутствует, переносим в Deleted...`);

        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: 'Deleted!A:P',
          valueInputOption: 'RAW',
          resource: { values: [data[i]] },
        });

        console.log(`Строка #${rowIndex}: Очищаем из DB...`);
        await sheets.spreadsheets.values.clear({
          spreadsheetId,
          range: `DB!A${rowIndex}:P${rowIndex}`,
        });
      } else {
        console.log(`Строка #${rowIndex}: Товар найден, оставляем.`);
      }
    }
  } catch (error) {
    console.error('Ошибка при выполнении:', error);
  } finally {
    if (driver) {
      await driver.quit();
    }
    const elapsedTime = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`Скрипт отработал за ${elapsedTime} сек.`);
  }
}

checkAndDeleteProducts().catch(console.error);
