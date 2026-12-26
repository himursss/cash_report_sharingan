# Деплой на Supabase + Render

## Шаг 1 — Supabase (база данных)

1. Зайди на https://supabase.com → Sign Up (бесплатно)
2. New Project → придумай название (например `sharingan`) и пароль
3. Подожди ~1 минуту пока создастся
4. Иди в **Settings → Database → Connection string → URI**
5. Скопируй строку — выглядит так:
   ```
   postgresql://postgres:[YOUR-PASSWORD]@db.abcdefgh.supabase.co:5432/postgres
   ```
   Замени `[YOUR-PASSWORD]` на пароль который ты ввёл при создании

---

## Шаг 2 — GitHub (код)

1. Зайди на https://github.com → New repository
2. Назови `cash-report-sharingan` → Create
3. Открой папку проекта в терминале:
   ```
   cd c:\Users\kassa\Documents\OperatorBeka
   git init
   git add .
   git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/ТВО_ИМЯ/cash-report-sharingan.git
   git push -u origin main
   ```

---

## Шаг 3 — Render (сервер)

1. Зайди на https://render.com → Sign Up with GitHub
2. New → Web Service → выбери репозиторий `cash-report-sharingan`
3. Настройки:
   - **Name:** cash-report-sharingan
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Environment Variables → Add:
   - `DATABASE_URL` = вставь строку из Supabase
   - `NODE_ENV` = `production`
5. Create Web Service

---

## Шаг 4 — Инициализация базы данных

После деплоя нужно создать таблицы и добавить пользователей.

В Render → твой сервис → Shell:
```
node server/init-db.js
```

Или добавь в Build Command:
```
npm install && node server/init-db.js
```

---

## Готово!

Render даст тебе URL типа:
```
https://cash-report-sharingan.onrender.com
```

Дай этот адрес операторам — открывается с любого телефона/планшета/ПК.

---

## Аккаунты по умолчанию

| Логин | Пароль | Роль |
|-------|--------|------|
| sharingan | admin123 | Админ |
| gulnaz | (первый вход) | Оператор |
| anel | (первый вход) | Оператор |
| beka | (первый вход) | Оператор |

**Сразу смени пароль sharingan после первого входа!**
