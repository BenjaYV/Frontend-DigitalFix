
import { Injectable, inject } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { Observable, from, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { environment } from '../environments/environment';

export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'CLIENTE';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private msalService = inject(MsalService);

  // Obtiene la cuenta activa de Microsoft Entra ID.
  getAccount() {
    let account = this.msalService.instance.getActiveAccount();

    if (!account) {
      const accounts = this.msalService.instance.getAllAccounts();

      if (accounts.length > 0) {
        account = accounts[0];
        this.msalService.instance.setActiveAccount(account);
      }
    }

    return account;
  }

  // Obtiene el rol desde los tokens de autenticación.
  getUserRole(): Observable<UserRole> {
    const account = this.getAccount();

    if (!account) {
      console.warn('[AuthService] No hay una cuenta autenticada.');
      return of('CLIENTE');
    }

    return from(
      this.msalService.instance.acquireTokenSilent({
        scopes: [environment.api.scope],
        account
      })
    ).pipe(
      map((response) => {
        const role = this.extractRole(
          response.accessToken,
          response.idTokenClaims,
          account
        );

        console.log(
          `[AuthService] Usuario: ${account.username} | Rol: ${role}`
        );

        return role;
      }),
      catchError((error) => {
        console.error(
          '[AuthService] No se pudo obtener el Access Token:',
          error
        );

        const role = this.extractRole(
          null,
          account.idTokenClaims,
          account
        );

        console.warn(
          `[AuthService] Rol obtenido desde el ID Token: ${role}`
        );

        return of(role);
      })
    );
  }

  // Extrae y reconoce los roles entregados por Microsoft Entra ID.
  extractRole(
    accessToken: string | null,
    idTokenClaims: any,
    account: any
  ): UserRole {
    const roles: string[] = [];

    // 1. Leer los roles del Access Token.
    if (accessToken) {
      try {
        const tokenPart = accessToken.split('.')[1]
          .replace(/-/g, '+')
          .replace(/_/g, '/');

        const normalizedToken = tokenPart.padEnd(
          Math.ceil(tokenPart.length / 4) * 4,
          '='
        );

        const payload = JSON.parse(atob(normalizedToken));

        if (Array.isArray(payload.roles)) {
          roles.push(...payload.roles);
        } else if (typeof payload.roles === 'string') {
          roles.push(payload.roles);
        }

        const uriRole =
          payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

        if (Array.isArray(uriRole)) {
          roles.push(...uriRole);
        } else if (typeof uriRole === 'string') {
          roles.push(uriRole);
        }
      } catch (error) {
        console.warn('[AuthService] No se pudo leer el Access Token.');
      }
    }

    // 2. Leer los roles del ID Token.
    const claims = idTokenClaims || account?.idTokenClaims;

    if (claims) {
      if (Array.isArray(claims.roles)) {
        roles.push(...claims.roles);
      } else if (typeof claims.roles === 'string') {
        roles.push(claims.roles);
      }

      const uriRole =
        claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

      if (Array.isArray(uriRole)) {
        roles.push(...uriRole);
      } else if (typeof uriRole === 'string') {
        roles.push(uriRole);
      }
    }

    // 3. Normalizar y reconocer los roles.
    const normalizedRoles = roles.map(role =>
      String(role).toUpperCase().replace('ROLE_', '').trim()
    );

    if (normalizedRoles.includes('ADMIN')) {
      return 'ADMIN';
    }

    if (normalizedRoles.includes('SUPERVISOR')) {
      return 'SUPERVISOR';
    }

    if (normalizedRoles.includes('CLIENTE')) {
      return 'CLIENTE';
    }

    // 4. Si no hay roles, se utiliza CLIENTE como rol visual predeterminado.
    // La autorización real debe realizarla siempre el backend.
    console.warn(
      '[AuthService] No se encontró un rol válido en los tokens.',
      normalizedRoles
    );

    return 'CLIENTE';
  }
}
