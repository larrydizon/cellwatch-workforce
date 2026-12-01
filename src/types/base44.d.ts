
import '@base44/sdk/dist/modules/integrations.types.js';
import '@base44/sdk/dist/client.types.js';
declare module '@base44/sdk/dist/modules/integrations.types.js' {
 interface CoreIntegrations { UploadPublicFile(input: {file: File}): Promise<{file_url: string}>; }
}
declare module '@base44/sdk/dist/client.types.js' {
 interface Base44Client { users: {inviteUser(email: string, role: string): Promise<unknown>}; }
}
