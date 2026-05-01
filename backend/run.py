import uvicorn


if __name__ == "__main__":
    print("🚀 Запуск системы управления ремонтами...")
    print("🌐 API будет доступно по адресу: http://localhost:8000")
    print("📚 Документация: http://localhost:8000/docs")

    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        log_level="info"
    )