"""Just enough of the ONNX file format to open Kokoro up: every field that is not named here is kept as it is."""
from google.protobuf import descriptor_pb2 as d, descriptor_pool, message_factory
def make():
    F = d.FieldDescriptorProto
    f = d.FileDescriptorProto(name="mini.proto", package="mini", syntax="proto2")
    def msg(name, *fields):
        m = f.message_type.add(name=name)
        for n, num, kind, many in fields:
            x = m.field.add(name=n, number=num, label=F.LABEL_REPEATED if many else F.LABEL_OPTIONAL)
            if isinstance(kind, str): x.type = F.TYPE_MESSAGE; x.type_name = ".mini." + kind
            else: x.type = kind
    s, b, i = F.TYPE_STRING, F.TYPE_BYTES, F.TYPE_INT64
    msg("Tensor", ("dims", 1, i, 1), ("data_type", 2, F.TYPE_INT32, 0), ("name", 8, s, 0), ("raw_data", 9, b, 0))
    msg("Attribute", ("name", 1, s, 0), ("t", 5, "Tensor", 0), ("i", 3, i, 0))
    msg("Node", ("input", 1, s, 1), ("output", 2, s, 1), ("name", 3, s, 0), ("op_type", 4, s, 0), ("attribute", 5, "Attribute", 1))
    msg("Dim", ("dim_value", 1, i, 0), ("dim_param", 2, s, 0))
    msg("Shape", ("dim", 1, "Dim", 1))
    msg("TensorType", ("elem_type", 1, F.TYPE_INT32, 0), ("shape", 2, "Shape", 0))
    msg("Type", ("tensor_type", 1, "TensorType", 0))
    msg("ValueInfo", ("name", 1, s, 0), ("type", 2, "Type", 0))
    msg("Graph", ("node", 1, "Node", 1), ("name", 2, s, 0), ("initializer", 5, "Tensor", 1), ("input", 11, "ValueInfo", 1), ("output", 12, "ValueInfo", 1), ("value_info", 13, "ValueInfo", 1))
    msg("Model", ("ir_version", 1, i, 0), ("graph", 7, "Graph", 0))
    p = descriptor_pool.DescriptorPool(); p.Add(f)
    return message_factory.GetMessageClass(p.FindMessageTypeByName("mini.Model")), message_factory.GetMessageClass(p.FindMessageTypeByName("mini.ValueInfo"))
Model, ValueInfo = make()
