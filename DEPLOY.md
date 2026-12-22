# Деплой «Дисковода» на VPS (Docker + HTTPS)

## 1. Требования
- VPS с Ubuntu 22.04/24.04 (хватит 1 vCPU, 1–2 GB RAM для 20–50 человек)
- Домен, направленный A-записью на IP вашего VPS (нужен для **HTTPS**, без которого браузеры блокируют микрофон, камеру и демонстрацию экрана)
- Установленные **Docker** и **Docker Compose**

## 2. Запуск в Docker
1. Скопируйте проект на сервер (через `git clone` или `scp`).
2. При необходимости задайте `JWT_SECRET` в `docker-compose.yml`.
3. Запустите сборку и контейнеры:
   ```bash
   docker compose up -d --build
   ```
4. Посмотрите первый админский инвайт-код (если база пустая):
   ```bash
   docker compose logs backend
   ```
   По умолчанию это `DISCOVOD-ADMIN`.

Все данные сохраняются на хосте в папках:
- `./data/db/discovod.db` (база данных SQLite)
- `./data/uploads/` (аватарки, баннеры, вложения, эмодзи, стикеры)

## 3. HTTPS (обязательно для WebRTC голоса/видео)
Пример конфигурации лежит в `deploy/nginx.conf`:
1. Установите Nginx и Certbot на хост.
2. Поменяйте `your-domain.ru` на свой домен и выпустите сертификат:
   ```bash
   sudo certbot --nginx -d your-domain.ru
   ```
3. Обновите `docker-compose.yml`, чтобы `frontend` слушал, например, `127.0.0.1:8081:80`, и проксируйте на него из системного Nginx.

## 4. Если у кого-то из друзей не слышно голос (строгий NAT)
Раскомментируйте сервис `coturn` в `docker-compose.yml`, откройте порт `3478` (TCP/UDP) и укажите при сборке фронтенда:
- `VITE_TURN_URL=turn:your-domain.ru:3478`
- `VITE_TURN_USER=discovod`
- `VITE_TURN_PASS=StrongPasswordHere`
