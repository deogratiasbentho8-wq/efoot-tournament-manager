const env = import.meta.env as Record<string, string | undefined>;

export const COMMUNITY_CONFIG = {
  // Lien du groupe / communauté WhatsApp (configurable via VITE_WHATSAPP_COMMUNITY_URL)
  whatsappCommunityUrl:
    env.VITE_WHATSAPP_COMMUNITY_URL?.trim() || 'https://wa.me/22900000000',
  // Lien direct pour écrire à l'organisateur sans afficher de numéro (configurable via VITE_WHATSAPP_ADMIN_URL ou VITE_WHATSAPP_CONTACT_NUMBER)
  whatsappAdminHref: (() => {
    const directUrl = env.VITE_WHATSAPP_ADMIN_URL?.trim();
    if (directUrl) return directUrl;
    const raw = (env.VITE_WHATSAPP_CONTACT_NUMBER?.trim() || '2290100000000').replace(/[^\d]/g, '');
    return `https://wa.me/${raw || '2290100000000'}`;
  })(),
};
