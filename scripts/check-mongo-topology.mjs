import mongoose from "mongoose"

const uri = process.env.MONGODB_URI
if (!uri) {
    process.stderr.write("[deploy] Defina MONGODB_URI antes de iniciar o Zaturno.\n")
    process.exitCode = 1
} else {
    const connection = mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 })
    try {
        await connection.asPromise()
        const hello = await connection.db.admin().command({ hello: 1 })
        if (hello.msg !== "isdbgrid" && !(hello.setName && hello.isWritablePrimary)) {
            process.stderr.write("[deploy] MongoDB sem replica set com primário gravável ou cluster fragmentado. Migre a topologia antes de iniciar o Zaturno (aicontext/modules/whatsapp.md).\n")
            process.exitCode = 1
        }
    } catch {
        process.stderr.write("[deploy] Não foi possível verificar a topologia do MongoDB. Confira conectividade, autenticação e MONGODB_URI.\n")
        process.exitCode = 1
    } finally {
        await connection.close()
    }
}
