use sea_orm::*;
use sea_orm::prelude::*;
use crate::entities::postgres::documents;

pub async fn list_all(db: &DatabaseConnection, limit: u64) -> Result<Vec<documents::Model>, DbErr> {
    documents::Entity::find()
        .order_by(documents::Column::CreatedAt, Order::Desc)
        .limit(limit)
        .all(db)
        .await
}

pub async fn find_by_document_id(db: &DatabaseConnection, document_id: &Uuid) -> Result<Option<documents::Model>, DbErr> {
    documents::Entity::find()
        .filter(documents::Column::DocumentId.eq(*document_id))
        .one(db)
        .await
}

pub async fn search(db: &DatabaseConnection, query: &str, limit: u64) -> Result<Vec<documents::Model>, DbErr> {
    let pattern = format!("%{}%", query);
    documents::Entity::find()
        .filter(
            Condition::any()
                .add(documents::Column::Title.contains(&pattern))
                .add(documents::Column::Content.contains(&pattern))
                .add(documents::Column::ProjectName.contains(&pattern))
        )
        .order_by(documents::Column::CreatedAt, Order::Desc)
        .limit(limit)
        .all(db)
        .await
}

pub async fn find_by_session(db: &DatabaseConnection, session_id: &str, limit: u64) -> Result<Vec<documents::Model>, DbErr> {
    documents::Entity::find()
        .filter(documents::Column::SessionId.eq(session_id))
        .order_by(documents::Column::CreatedAt, Order::Desc)
        .limit(limit)
        .all(db)
        .await
}

pub async fn find_by_project(db: &DatabaseConnection, project_id: &str, limit: u64) -> Result<Vec<documents::Model>, DbErr> {
    documents::Entity::find()
        .filter(documents::Column::ProjectId.eq(project_id))
        .order_by(documents::Column::CreatedAt, Order::Desc)
        .limit(limit)
        .all(db)
        .await
}

pub async fn create(db: &DatabaseConnection, model: documents::ActiveModel) -> Result<documents::Model, DbErr> {
    model.insert(db).await
}

#[allow(clippy::too_many_arguments)]
pub async fn update_fields(
    db: &DatabaseConnection,
    document_id: Uuid,
    title: Option<String>,
    doc_type: Option<String>,
    slug: Option<String>,
    category: Option<String>,
    purpose: Option<String>,
    project_name: Option<String>,
    tags: Option<Vec<String>>,
) -> Result<documents::Model, DbErr> {
    let existing = documents::Entity::find()
        .filter(documents::Column::DocumentId.eq(document_id))
        .one(db)
        .await?
        .ok_or_else(|| DbErr::Custom(format!("Document not found: {}", document_id)))?;

    let mut am: documents::ActiveModel = existing.into();
    if let Some(v) = title {
        am.title = Set(v);
    }
    if let Some(v) = doc_type {
        am.doc_type = Set(v);
    }
    if let Some(v) = slug {
        am.slug = Set(Some(v));
    }
    if let Some(v) = category {
        am.category = Set(Some(v));
    }
    if let Some(v) = purpose {
        am.purpose = Set(Some(v));
    }
    if let Some(v) = project_name {
        am.project_name = Set(Some(v));
    }
    if let Some(v) = tags {
        am.tags = Set(Some(v));
    }
    am.updated_by = Set(Some("control-app".to_string()));
    am.updated_at = Set(Some(chrono::Utc::now().into()));
    am.update(db).await
}

pub async fn get_by_id(db: &DatabaseConnection, document_id: Uuid) -> Result<Option<documents::Model>, DbErr> {
    find_by_document_id(db, &document_id).await
}
