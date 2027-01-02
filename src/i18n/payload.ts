export default {
  en: {
    "payload.page.title": "Payload rules",
    "payload.page.what": "payload rules",
    "payload.page.add": "Add rule",
    "payload.page.search": "Search rules",
    "payload.page.searchHint": "Search models or fields",

    "payload.action.default": "Add if missing",
    "payload.action.override": "Always set",
    "payload.action.filter": "Remove",
    "payload.effect.default": "Adds the field only when the request lacks it.",
    "payload.effect.override": "Sets the field to this value, whether or not the request has it.",
    "payload.effect.filter": "Removes the field before sending the request.",

    "payload.col.rule": "Rule",
    "payload.col.model": "Models",
    "payload.col.action": "Action",
    "payload.col.fields": "Fields",
    "payload.row.separator": ", ",
    "payload.row.summary": "{action}: {fields}",
    "payload.row.withProtocol": "{model} ({protocol})",
    "payload.row.noModel": "Unspecified model",
    "payload.row.noFields": "No fields",
    "payload.row.edit": "Edit",
    "payload.row.remove": "Remove rule",

    "payload.empty.title": "No rules yet",
    "payload.empty.description": "Requests go to the provider as they are.",
    "payload.empty.noMatch": "No rules match",
    "payload.empty.clear": "Clear search",

    "payload.add.allModels": "All models",
    "payload.add.modelHint":
      "Leave empty to apply the rule to every model. * stands for any text, for example claude-*.",
    "payload.add.protocol": "Protocol",
    "payload.add.anyProtocol": "All",
    "payload.add.path": "Field",
    "payload.add.pathExample": "reasoning.effort",
    "payload.add.pathRequired": "Enter a field.",
    "payload.add.pathRepeated": "This field is already listed above.",
    "payload.add.value": "Value",
    "payload.add.valueExample": "medium",
    "payload.add.valueHint":
      "Numbers, true, false, and JSON keep their type; all other values are sent as text.",
    "payload.add.addField": "Add another field",
    "payload.add.removeField": "Remove field {number}",
    "payload.add.submit": "Add",
    "payload.add.added": "Rule added.",

    "payload.edit.title": "Edit rule",
    "payload.edit.submit": "Save",
    "payload.edit.saved": "Rule saved.",
    "payload.edit.ownProtocols": "Different for each model",

    "payload.panel.label": "Payload rule",
    "payload.panel.content": "Content",

    "payload.remove.title": "Remove this rule?",
    "payload.remove.description": "It no longer changes requests to {models}.",
    "payload.remove.action": "Remove",
    "payload.remove.removed": "Rule removed.",
  },
};
