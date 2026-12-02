/* jshint indent: 2 */

// append-only audit trail. Intentionally has no foreign keys: rows must survive
// deletion of the project/subject/study they refer to, so uids are stored as plain strings
module.exports = function (sequelize, DataTypes) {
  return sequelize.define(
    'audit_log',
    {
      id: {
        type: DataTypes.INTEGER(10).UNSIGNED,
        allowNull: false,
        primaryKey: true,
        autoIncrement: true,
      },
      action: {
        type: DataTypes.STRING(64),
        allowNull: false,
      },
      entity_type: {
        type: DataTypes.STRING(64),
        allowNull: false,
      },
      projectuid: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      subjectuid: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      studyuid: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      series_uid: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      username: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      old_value: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      new_value: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      createdtime: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: sequelize.fn('current_timestamp'),
      },
    },
    {
      tableName: 'audit_log',
      timestamps: false,
      indexes: [
        { name: 'audit_log_project_study_time', fields: ['projectuid', 'studyuid', 'createdtime'] },
        { name: 'audit_log_username', fields: ['username'] },
        { name: 'audit_log_action', fields: ['action'] },
        { name: 'audit_log_createdtime', fields: ['createdtime'] },
      ],
    }
  );
};
