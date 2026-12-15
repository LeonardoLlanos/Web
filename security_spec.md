# Especificación de Seguridad — Portal Departamental DeMolay Cochabamba

## 1. Invariantes de Datos y Seguridad

1. **Membresía Única Capitular:** Todo miembro autenticado pertenece a un único `activeChapterId`. Ningún usuario puede auto-asignarse múltiples capítulos ni cambiar su `role` o `activeChapterId` directamente en `users/{uid}`; las transferencias deben pasar por `/transfers/{transferId}` y aprobación de autoridad autorizada.
2. **Aislamiento por Capítulo:** Los registros de asistencia, cuotas, actas y solicitudes de un capítulo solo pueden ser leídos o modificados por miembros/oficiales de ese mismo `chapterId` o por la Administración/Autoridad Departamental según sus permisos.
3. **Aislamiento de PII y Protección de Menores:** Datos sensibles (`phone`, `ciNumber`, `birthDate`, `address`, `guardianName`, `guardianPhone`) viven exclusivamente en `/users/{uid}/private/{docId}` y solo son accesibles por el titular, Escriba/Consejo del mismo capítulo, Administración Departamental o Administrador Técnico.
4. **Historial Inmutable:** Las gestiones cerradas (`status == 'cerrada'`), los grados otorgados y la bitácora `/audit_logs/{logId}` no pueden ser eliminados ni adulterados desde el cliente.
5. **Prevención de Escalación de Privilegios:** Ningún usuario puede escribir en `/admins/{uid}` o elevar su propio `role` en `/users/{uid}` al registrarse o actualizar su perfil.

## 2. Payloads Adversarios ("Dirty Dozen")

1. **Auto-escalación al crear perfil:** `POST /users/{uid}` con `role: "admin_tecnico"` desde usuario no admin -> `PERMISSION_DENIED`.
2. **Cambio no autorizado de rol en update:** `PATCH /users/{uid}` cambiando `role` a `"tesorero"` por el propio miembro -> `PERMISSION_DENIED`.
3. **Doble membresía / cambio directo de capítulo:** `PATCH /users/{uid}` modificando `activeChapterId` sin flujo de transferencia aprobado -> `PERMISSION_DENIED`.
4. **Lectura cruzada de cuotas de otro capítulo:** `GET /fees/{feeId}` de `chapterId: "cap-tunari"` por miembro de `"cap-piloto"` -> `PERMISSION_DENIED`.
5. **Lectura masiva sin filtro de directorio privado PII:** `LIST /users/{uid}/private` por otro miembro común -> `PERMISSION_DENIED`.
6. **Aprobación propia de solicitud:** `PATCH /requests/{requestId}` cambiando `status` a `"aprobada"` por el solicitante (`memberId == auth.uid` con rol `miembro`) -> `PERMISSION_DENIED`.
7. **Campo fantasma (Shadow Update):** `PATCH /requests/{requestId}` enviando `isSuperApproved: true` -> `PERMISSION_DENIED`.
8. **Envenenamiento de ID:** `SET /chapters/../../../evil_id` o ID > 128 chars -> `PERMISSION_DENIED`.
9. **Envenenamiento de tamaño (Denial of Wallet):** `POST /requests/{id}` con `detail` de 50,000 caracteres -> `PERMISSION_DENIED`.
10. **Manipulación de auditoría:** `DELETE /audit_logs/{logId}` o `UPDATE /audit_logs/{logId}` -> `PERMISSION_DENIED`.
11. **Falsificación de autoría en asistencia:** `POST /attendance/{id}` por un miembro común marcándose `"presente"` sin rol de `escriba`/`maestre_consejero`/`admin` -> `PERMISSION_DENIED`.
12. **Falsificación de correo no verificado:** Acceso de rol administrador cuando `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
