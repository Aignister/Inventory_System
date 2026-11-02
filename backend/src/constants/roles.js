const ROLE_INFO = {
  ADMIN: {
    label: 'Administrador',
    summary: 'Acceso total: usuarios, catálogos, desactivar y reactivar registros, y todo lo de los demás roles.',
  },
  MANAGER: {
    label: 'Gerente',
    summary: 'Gestiona catálogos, compras, ventas, ajustes de inventario y reglas de alerta. No administra usuarios ni desactiva registros.',
  },
  OPERATOR: {
    label: 'Operador',
    summary: 'Registra movimientos, producción, transferencias, recepciones y envíos, y crea órdenes. No edita catálogos ni ajusta inventario.',
  },
  VIEWER: {
    label: 'Consulta',
    summary: 'Solo lectura: ve tableros, inventario, órdenes y alertas, sin modificar nada.',
  },
};

module.exports = { ROLE_INFO };
