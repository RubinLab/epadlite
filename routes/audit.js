// defines routes for listing audit logs
async function auditRoutes(fastify) {
  const querystring = {
    type: 'object',
    properties: {
      subject: { type: 'string' },
      study: { type: 'string' },
      series: { type: 'string' },
      username: { type: 'string' },
      action: { type: 'string' },
      from: { type: 'string', description: 'ISO date, inclusive' },
      to: { type: 'string', description: 'ISO date, inclusive' },
      limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
      offset: { type: 'integer', minimum: 0, default: 0 },
    },
  };

  // all audit logs, admin only. also filterable by project
  fastify.route({
    method: 'GET',
    url: '/audit',
    schema: {
      tags: ['audit'],
      querystring: {
        ...querystring,
        properties: { ...querystring.properties, project: { type: 'string' } },
      },
    },
    handler: fastify.getAuditLogs,
  });

  // audit logs of a project, admin or project owner
  fastify.route({
    method: 'GET',
    url: '/projects/:project/audit',
    schema: {
      tags: ['audit', 'project'],
      params: {
        type: 'object',
        properties: { project: { type: 'string' } },
      },
      querystring,
    },
    handler: fastify.getAuditLogs,
  });
}

module.exports = auditRoutes;
