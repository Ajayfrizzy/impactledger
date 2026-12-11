import api from '@forge/api';

// This check must run in the resolver invocation of the actor requesting setup.
// An app principal or a browser-supplied permission result is never sufficient.
export async function hasCurrentGlobalJiraAdmin({ client = api } = {}) {
  try {
    const response = await client
      .asUser()
      .requestJira(api.route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!response?.ok) return false;
    const body = await response.json();
    return body?.permissions?.ADMINISTER?.havePermission === true;
  } catch {
    return false;
  }
}
